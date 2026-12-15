import { joinRoom, type MessageAction, type RequestAction, type Room, type RoomError, type SharedState, type UserState } from "trystero"
import { ArmAlarm, DisarmAlarm, HasMedia, ObsPublish, SaveSessionLog, ShowAlert, StoreMedia } from "../../../wailsjs/go/main/App"
import { main } from "../../../wailsjs/go/models"
import { EventsOn } from "../../../wailsjs/runtime/runtime"
import { playSound, preloadSound } from "../audio"
import { isHash, mediaUrl, toBase64 } from "../bytes"
import { formatClock, t } from "../i18n"
import { library$, type MediaItem } from "../library"
import { rememberRoom, settings$ } from "../settings"
import { Observable } from "../store"
import { turnConfig, turnKey } from "../turn"
import { RoomClock } from "./clock"
import { sessionStem, type LogEvent, type LogKind } from "./log"
import {
  defaultLogo,
  defaultPool,
  defaultTimer,
  moveInOrder,
  phase,
  pickSound,
  type LogoState,
  type MetaState,
  type PoolEntry,
  type PoolMode,
  type PoolState,
  type Presence,
  type TimerAction,
  type TimerState,
} from "./model"

const appId = "malongobot/v1"
const maxFileBytes = 12 * 1024 * 1024
const clockSampleEveryMs = 15_000
const fileTimeoutMs = 90_000
/** How long a failed connection keeps the room's warning up (Trystero keeps retrying meanwhile). */
const connectIssueTtlMs = 3 * 60_000

export type Participant = {
  userId: string
  name: string
  self: boolean
  soundCount: number
  rttMs: number | null
}

export type RoomSnapshot = {
  code: string
  selfId: string
  /** At least one other participant is connected. */
  connected: boolean
  meta: MetaState
  timer: TimerState
  pool: PoolState
  logo: LogoState
  participants: Participant[]
  /** Every sound in the room pool (all online participants), in a stable order. */
  available: PoolEntry[]
  /** Alarm tag of the last episode end heard in this session. */
  lastFired: string | null
  /** Bumped whenever a file arrives from another participant (lets images retry). */
  mediaVersion: number
  /** This participant's log of the session. */
  log: LogEvent[]
  /** Someone was found in the room but the direct connection to them failed (a TURN server would help). */
  connectIssue: ConnectIssue | null
}

export type ConnectIssue = {
  /** How many participants we couldn't connect to. */
  peers: number
  /** A TURN server was set when it failed (so its address or credentials are likely wrong). */
  turnConfigured: boolean
  /** When the latest failure happened. */
  at: number
}

export type CreateOptions = { name: string; durationMs: number }

export class RoomSession {
  readonly code: string
  /** The TURN setup this session joined with (settings changes apply on the next join). */
  readonly turnKey: string
  readonly snapshot$: Observable<RoomSnapshot>
  readonly errors$ = new Observable<{ message: string; at: number } | null>(null)

  private room: Room
  private timerState: SharedState<TimerState>
  private poolState: SharedState<PoolState>
  private logoState: SharedState<LogoState>
  private metaState: SharedState<MetaState>
  private presence: UserState<Presence>
  private fileAction: RequestAction<string, ArrayBuffer>
  private clockAction: RequestAction<number, number>
  private nudge: MessageAction<string>

  private clock = new RoomClock()
  private selfId = ""
  private fetching = new Set<string>()
  private fired = new Set<string>()
  private armed: { tag: string; localEnd: number; logo: string | null } | null = null
  private lastFired: string | null = null
  private mediaVersion = 0
  private log: LogEvent[] = []
  private logKeys = new Set<string>()
  private logFile: string
  private lastObs = ""
  private connectFailures = new Map<string, { at: number; turnConfigured: boolean }>()
  private cleanups: (() => void)[] = []
  private left = false

  constructor(code: string) {
    this.code = code
    this.logFile = `${sessionStem(code)}.json`
    const s = settings$.get()
    const turn = turnConfig(s)
    this.turnKey = turnKey(s)
    this.room = joinRoom(
      {
        appId,
        password: code,
        identity: "local",
        maxReceiveBytes: maxFileBytes,
        relayConfig: { warnOnRelayFailure: false },
        ...(turn ? { turnConfig: turn } : {}),
      },
      code,
    )

    const initialTimer = defaultTimer(s.defaultDurationMin * 60_000)
    this.timerState = this.room.makeState<TimerState>("timer", initialTimer) as SharedState<TimerState>
    this.poolState = this.room.makeState<PoolState>("pool", defaultPool) as SharedState<PoolState>
    this.logoState = this.room.makeState<LogoState>("logo", defaultLogo) as SharedState<LogoState>
    this.metaState = this.room.makeState<MetaState>("meta", { name: "" }) as SharedState<MetaState>
    this.presence = this.room.makeUserState<Presence>("presence", { name: "", sounds: [] }) as UserState<Presence>
    this.fileAction = this.room.makeAction<string, ArrayBuffer>("file", { kind: "request" })
    this.clockAction = this.room.makeAction<number, number>("clock", { kind: "request" })
    this.nudge = this.room.makeAction<string>("nudge")

    this.snapshot$ = new Observable(this.buildSnapshot())
    this.wire()
  }

  /** Room time in ms: use this, not Date.now(), to read the timer. */
  now(): number {
    return this.clock.now()
  }

  /** Finishes joining: publishes our presence and, for a new room, its initial state. */
  async open(create?: CreateOptions) {
    const self = await this.room.getSelf()
    this.selfId = self.userId
    await this.publishPresence()
    if (create) {
      await this.metaState.set({ name: create.name })
      await this.timerState.set({ ...defaultTimer(create.durationMs), actor: this.nickname(), action: "create" })
    }
    await rememberRoom(this.code, create?.name ?? this.metaState.get().name)
    this.emit()
  }

  async leave() {
    if (this.left) return
    this.left = true
    this.cleanups.forEach((f) => f())
    await DisarmAlarm()
    await ObsPublish(JSON.stringify({ status: "none" }))
    await this.room.leave()
  }

  // --- wiring -------------------------------------------------------------

  private wire() {
    const on = (unsub: () => void) => this.cleanups.push(unsub)

    on(this.timerState.onChange((tm, ctx) => {
      this.logTimer(tm, ctx.timestamp)
      this.onTimerChange()
    }))
    on(this.poolState.onChange(() => this.emit()))
    on(this.logoState.onChange(() => this.onLogoChange()))
    on(this.metaState.onChange((meta) => {
      if (meta?.name) void rememberRoom(this.code, meta.name)
      this.emit()
    }))
    on(this.presence.onChange(() => this.emit()))

    on(this.room.onPeerJoin(({ peerId }) => {
      this.connectFailures.delete(peerId)
      void this.sampleBurst(peerId)
      this.emit()
    }))
    on(this.room.onPeerLeave(({ peerId }) => {
      if (this.clock.remove(peerId)) this.syncAlarm()
      this.emit()
    }))
    on(this.room.onError((e) => this.onRoomError(e)))

    // Files: whoever has a sound or logo sends it to whoever asks.
    on(this.fileAction.onRequest(async (hash) => {
      if (!isHash(hash) || !(await HasMedia(hash))) throw new Error("not found")
      const res = await fetch(mediaUrl(hash))
      if (!res.ok) throw new Error("not found")
      return await res.arrayBuffer()
    }))
    on(this.clockAction.onRequest(() => Date.now()))

    // "nudge" asks every participant to show the alert right now (test button).
    on(this.nudge.onMessage((kind) => {
      if (kind === "test") void this.testAlert(false)
    }))

    on(EventsOn("alarm:fired", (tag: string) => this.onAlarm(tag)))

    // Keep our presence in sync with the nickname and the library pool selection.
    let presenceTimer: number | undefined
    const republish = () => {
      clearTimeout(presenceTimer)
      presenceTimer = window.setTimeout(() => void this.publishPresence(), 150)
    }
    on(settings$.subscribe(republish))
    on(library$.subscribe(republish))

    const sampler = window.setInterval(() => {
      for (const peerId of Object.keys(this.room.getPeers())) void this.sampleClock(peerId)
    }, clockSampleEveryMs)
    on(() => clearInterval(sampler))
  }

  private nickname(): string {
    return settings$.get().nickname || "?"
  }

  private async publishPresence() {
    if (this.left) return
    const sounds = library$.get().sounds
      .filter((s) => s.inPool)
      .map((s) => ({ hash: s.hash, name: s.name, mime: s.mime, durationMs: s.durationMs }))
    await this.presence.set({ name: this.nickname(), sounds })
  }

  /** A few quick samples right after a peer connects: the first round trips are slow and noisy. */
  private async sampleBurst(peerId: string) {
    for (let i = 0; i < 5 && !this.left; i++) {
      await new Promise((r) => setTimeout(r, 300))
      await this.sampleClock(peerId)
    }
  }

  private async sampleClock(peerId: string) {
    try {
      const changed = await this.clock.sample(peerId, () =>
        this.clockAction.request(0, { target: peerId, timeoutMs: 5000 }),
      )
      if (changed) this.syncAlarm()
      this.emit()
    } catch {
      // peer left or timed out; the next round will retry
    }
  }

  private onRoomError(e: RoomError) {
    if (e.code === "relay-failed") return // individual relays fail all the time; others take over
    if (e.code === "peer-connect-failed") {
      // Signaling found them but no network path worked: shown as a warning in the room, not a toast.
      this.connectFailures.set(e.peerId, { at: Date.now(), turnConfigured: e.turnConfigured })
      window.setTimeout(() => this.emit(), connectIssueTtlMs + 500) // let the warning expire
      this.emit()
      return
    }
    this.errors$.set({ message: t("error.generic", { msg: e.message }), at: Date.now() })
  }

  private connectIssue(): ConnectIssue | null {
    const connected = this.room.getPeers()
    const since = Date.now() - connectIssueTtlMs
    for (const [peerId, f] of this.connectFailures) {
      if (f.at < since || peerId in connected) this.connectFailures.delete(peerId)
    }
    const failures = [...this.connectFailures.values()]
    if (!failures.length) return null
    const latest = failures.reduce((a, b) => (b.at > a.at ? b : a))
    return { peers: failures.length, turnConfigured: latest.turnConfigured, at: latest.at }
  }

  // --- state reactions --------------------------------------------------------

  private onTimerChange() {
    const timer = this.timerState.get()
    const sound = timer.sound
    if (sound) {
      const entry = this.availableEntries().find((e) => e.hash === sound)
      void this.ensureMedia(sound, entry?.mime ?? "audio/mpeg", entry?.ownerId).then(() => preloadSound(sound))
    }
    this.syncAlarm()
    this.emit()
  }

  private onLogoChange() {
    const logo = this.logoState.get()
    if (logo.hash) void this.ensureMedia(logo.hash, logo.mime, logo.ownerId).then(() => this.syncAlarm(true))
    this.syncAlarm()
    this.emit()
  }

  /** Downloads a file from the participant who has it, unless we have it already. */
  private async ensureMedia(hash: string, mime: string, ownerId?: string) {
    if (this.fetching.has(hash) || (await HasMedia(hash))) return
    this.fetching.add(hash)
    try {
      const users = this.room.getUsers()
      const preferred = ownerId ? users[ownerId]?.peerIds ?? [] : []
      const others = Object.keys(this.room.getPeers()).filter((p) => !preferred.includes(p))
      for (const peerId of [...preferred, ...others]) {
        try {
          const data = await this.fileAction.request(hash, { target: peerId, timeoutMs: fileTimeoutMs })
          await StoreMedia(hash, mime, toBase64(data))
          this.mediaVersion++
          this.emit()
          return
        } catch {
          // try the next participant
        }
      }
    } finally {
      this.fetching.delete(hash)
    }
  }

  /** Public so the UI can fetch someone else's sound before previewing it. */
  async fetchSound(entry: PoolEntry) {
    await this.ensureMedia(entry.hash, entry.mime, entry.ownerId)
  }

  // --- alarm ----------------------------------------------------------------

  private alarmTag(timer: TimerState): string {
    return `${this.code}|${timer.episode}|${Math.round(timer.endsAt)}`
  }

  private alertRequest(timer: TimerState, tag: string): main.AlertRequest {
    return main.AlertRequest.createFrom({
      logoHash: this.logoState.get().hash ?? "",
      title: t("alert.title"),
      subtitle: t("alert.subtitle", { n: timer.episode, duration: formatClock(timer.durationMs) }),
      soundHash: timer.sound ?? "",
      tag,
    })
  }

  /** Schedules (or cancels) the Go-side alarm to match the shared timer. */
  private syncAlarm(force = false) {
    if (this.left) return
    const timer = this.timerState.get()
    if (timer.status !== "running") {
      if (this.armed) {
        this.armed = null
        void DisarmAlarm()
      }
      return
    }
    const tag = this.alarmTag(timer)
    const delay = timer.endsAt - this.clock.now()
    if (this.fired.has(tag) || delay < -5000) return // already rang, or ended long before we joined
    const localEnd = Date.now() + delay
    const logo = this.logoState.get().hash
    const a = this.armed
    if (!force && a && a.tag === tag && a.logo === logo && Math.abs(a.localEnd - localEnd) < 50) return
    this.armed = { tag, localEnd, logo }
    void ArmAlarm(Math.max(0, Math.round(delay)), this.alertRequest(timer, tag))
  }

  private async onAlarm(tag: string) {
    if (this.left || this.fired.has(tag) || this.armed?.tag !== tag) return
    this.fired.add(tag)
    this.armed = null
    this.lastFired = tag
    this.addLog("end", this.timerState.get().episode, "", Date.now())
    const sound = this.timerState.get().sound
    await playSound(sound && (await HasMedia(sound)) ? sound : null)
    this.emit()
  }

  /** Shows the alert and plays a sound from the pool right now. With everyone=true, on every PC. */
  async testAlert(everyone: boolean) {
    if (everyone) await this.nudge.send("test")
    const timer = this.timerState.get()
    const req = this.alertRequest(timer, "test")
    req.subtitle = t("alert.test")
    await ShowAlert(req)
    const sound = timer.sound
    await playSound(sound && (await HasMedia(sound)) ? sound : null)
  }

  // --- session log ----------------------------------------------------------

  private logTimer(tm: TimerState, at: number) {
    const kinds: Partial<Record<TimerAction, LogKind>> = { start: "start", next: "start", pause: "pause", resume: "resume", reset: "reset" }
    const kind = kinds[tm.action]
    if (kind) this.addLog(kind, tm.episode, tm.actor, Math.min(at || Date.now(), Date.now()))
  }

  private addLog(kind: LogKind, episode: number, actor: string, at: number) {
    const key = `${kind}|${episode}|${Math.round(at / 1000)}`
    if (this.logKeys.has(key)) return
    this.logKeys.add(key)
    this.log = [...this.log, { at, kind, episode, actor }].sort((a, b) => a.at - b.at)
    const doc = { room: this.metaState.get().name, code: this.code, events: this.log }
    void SaveSessionLog(this.logFile, JSON.stringify(doc, null, 2)).catch(() => {})
  }

  // --- OBS ------------------------------------------------------------------

  /** Sends the timer to the OBS pages (in local time: they run on this PC). */
  private publishObs() {
    const tm = this.timerState.get()
    const state = {
      status: tm.status,
      episode: tm.episode,
      episodeLabel: t("timer.episode", { n: tm.episode }),
      durationMs: tm.durationMs,
      remainingMs: tm.remainingMs,
      endsAtLocal: Math.round(tm.endsAt - this.clock.offsetMs),
      logoHash: this.logoState.get().hash,
      room: this.metaState.get().name,
    }
    const json = JSON.stringify(state)
    if (json !== this.lastObs) {
      this.lastObs = json
      void ObsPublish(json)
    }
  }

  // --- actions --------------------------------------------------------------

  private async update(action: TimerAction, change: (t: TimerState, now: number) => Partial<TimerState> | null) {
    const prev = this.timerState.get()
    const patch = change(prev, this.clock.now())
    if (!patch) return
    await this.timerState.set({ ...prev, ...patch, actor: this.nickname(), action })
  }

  private pick(timer: TimerState) {
    return pickSound(timer, this.poolState.get(), this.availableEntries().map((e) => e.hash))
  }

  start() {
    return this.update("start", (tm, now) =>
      phase(tm, now) === "idle" ? { status: "running", endsAt: now + tm.remainingMs, ...this.pick(tm) } : null,
    )
  }

  pause() {
    return this.update("pause", (tm, now) =>
      phase(tm, now) === "running" ? { status: "paused", remainingMs: Math.max(0, tm.endsAt - now) } : null,
    )
  }

  resume() {
    return this.update("resume", (tm, now) =>
      tm.status === "paused" ? { status: "running", endsAt: now + tm.remainingMs } : null,
    )
  }

  /** Back to the start of the current episode, stopped. */
  reset() {
    return this.update("reset", (tm) => ({ status: "idle", remainingMs: tm.durationMs, endsAt: 0, sound: null }))
  }

  next() {
    return this.update("next", (tm, now) => ({
      status: "running",
      episode: tm.episode + 1,
      endsAt: now + tm.durationMs,
      remainingMs: tm.durationMs,
      ...this.pick(tm),
    }))
  }

  setDuration(ms: number) {
    return this.update("duration", (tm, now) => {
      const p = phase(tm, now)
      if (p === "idle") return { durationMs: ms, remainingMs: ms }
      if (p === "ended") return { durationMs: ms }
      return null
    })
  }

  setEpisode(n: number) {
    return this.update("episode", (tm) => (tm.status === "idle" ? { episode: Math.max(1, Math.round(n)) } : null))
  }

  startOver() {
    return this.update("episode", (tm) => ({ status: "idle", episode: 1, remainingMs: tm.durationMs, endsAt: 0, sound: null }))
  }

  reroll() {
    return this.update("reroll", (tm) => (tm.status === "idle" ? null : this.pick(tm)))
  }

  setPoolMode(mode: PoolMode) {
    return this.poolState.set({ ...this.poolState.get(), mode })
  }

  moveSound(hash: string, delta: number) {
    const available = this.availableEntries().map((e) => e.hash)
    return this.poolState.set(moveInOrder(this.poolState.get(), available, hash, delta))
  }

  setLogo(item: MediaItem | null) {
    return this.logoState.set(
      item
        ? { hash: item.hash, mime: item.mime, name: item.name, ownerId: this.selfId, actor: this.nickname() }
        : { ...defaultLogo, ownerId: this.selfId, actor: this.nickname() },
    )
  }

  // --- snapshot -------------------------------------------------------------

  /** userIds of participants online right now, ourselves included. */
  private onlineUsers(): string[] {
    const ids = new Set(Object.keys(this.room.getUsers()))
    if (this.selfId) ids.add(this.selfId)
    return [...ids]
  }

  private availableEntries(): PoolEntry[] {
    const all = this.presence.getAll()
    const out: PoolEntry[] = []
    const seen = new Set<string>()
    const users = this.onlineUsers().sort((a, b) => (a === this.selfId ? -1 : b === this.selfId ? 1 : a.localeCompare(b)))
    for (const uid of users) {
      const p = all[uid]
      if (!p) continue
      for (const s of p.sounds ?? []) {
        if (seen.has(s.hash)) continue
        seen.add(s.hash)
        out.push({ ...s, ownerId: uid, ownerName: p.name })
      }
    }
    return out
  }

  private buildSnapshot(): RoomSnapshot {
    const all = this.presence?.getAll() ?? {}
    const users = this.room.getUsers()
    const participants: Participant[] = this.onlineUsers().map((uid) => {
      const p = all[uid]
      const peerId = users[uid]?.peerIds?.[0]
      return {
        userId: uid,
        name: p?.name || "…",
        self: uid === this.selfId,
        soundCount: p?.sounds?.length ?? 0,
        rttMs: peerId ? this.clock.rtt(peerId) : null,
      }
    })
    participants.sort((a, b) => (a.self ? -1 : b.self ? 1 : a.name.localeCompare(b.name)))
    return {
      code: this.code,
      selfId: this.selfId,
      connected: Object.keys(this.room.getPeers()).length > 0,
      meta: this.metaState.get(),
      timer: this.timerState.get(),
      pool: this.poolState.get(),
      logo: this.logoState.get(),
      participants,
      available: this.availableEntries(),
      lastFired: this.lastFired,
      mediaVersion: this.mediaVersion,
      log: this.log,
      connectIssue: this.connectIssue(),
    }
  }

  private emit() {
    if (this.left) return
    this.snapshot$.set(this.buildSnapshot())
    this.publishObs()
  }
}

// --- the current session ---------------------------------------------------------

export const session$ = new Observable<RoomSession | null>(null)

export async function enterRoom(code: string, create?: CreateOptions): Promise<RoomSession> {
  await leaveRoom()
  const s = new RoomSession(code)
  session$.set(s)
  await s.open(create)
  return s
}

export async function leaveRoom() {
  const s = session$.get()
  if (!s) return
  session$.set(null)
  await s.leave()
}
