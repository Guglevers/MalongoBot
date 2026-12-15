// Shared room state and the pure functions that change it. Every participant
// holds a copy; Trystero replicates each namespace with last-writer-wins.

export type TimerStatus = "idle" | "running" | "paused"
export type TimerAction =
  | "none" | "create" | "start" | "pause" | "resume" | "reset" | "next" | "duration" | "episode" | "reroll"

export type TimerState = {
  status: TimerStatus
  episode: number
  durationMs: number
  /** When the episode ends, in room time (see RoomClock). Only meaningful while running. */
  endsAt: number
  /** Time left while idle or paused. */
  remainingMs: number
  /** Sound that plays when this episode ends (null = default chime). */
  sound: string | null
  /** Shuffle mode: sounds not played yet in this round. */
  bag: string[]
  /** Last sound picked, so shuffle avoids repeats and order mode knows where it is. */
  last: string | null
  /** Nickname of whoever made the last change, and what they did. */
  actor: string
  action: TimerAction
}

export type PoolMode = "shuffle" | "order"

export type PoolState = {
  mode: PoolMode
  /** Order mode: sound hashes in play order. Sounds not listed go at the end. */
  order: string[]
}

export type LogoState = {
  hash: string | null // null = default logo
  mime: string
  name: string
  ownerId: string // userId of who set it (has the file)
  actor: string
}

export type MetaState = { name: string }

export type PresenceSound = { hash: string; name: string; mime: string; durationMs: number }

export type Presence = {
  name: string
  sounds: PresenceSound[]
}

export type PoolEntry = PresenceSound & { ownerId: string; ownerName: string }

export const defaultTimer = (durationMs: number): TimerState => ({
  status: "idle",
  episode: 1,
  durationMs,
  endsAt: 0,
  remainingMs: durationMs,
  sound: null,
  bag: [],
  last: null,
  actor: "",
  action: "none",
})

export const defaultPool: PoolState = { mode: "shuffle", order: [] }
export const defaultLogo: LogoState = { hash: null, mime: "", name: "", ownerId: "", actor: "" }

// --- timer ------------------------------------------------------------------

export type Phase = "idle" | "running" | "paused" | "ended"

export function phase(t: TimerState, now: number): Phase {
  if (t.status === "running") return now >= t.endsAt ? "ended" : "running"
  return t.status
}

export function remaining(t: TimerState, now: number): number {
  // While room time settles (first clock samples) it can move back a little:
  // never show more than a full episode.
  return t.status === "running" ? Math.min(t.durationMs, Math.max(0, t.endsAt - now)) : t.remainingMs
}

// --- pool -------------------------------------------------------------------

/** Available sounds in play order for order mode. */
export function orderedPool(order: string[], available: string[]): string[] {
  const avail = new Set(available)
  const listed = order.filter((h) => avail.has(h))
  const listedSet = new Set(listed)
  return [...listed, ...available.filter((h) => !listedSet.has(h))]
}

function shuffled<T>(items: T[], rng: () => number): T[] {
  const a = [...items]
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1))
    ;[a[i], a[j]] = [a[j], a[i]]
  }
  return a
}

/**
 * Picks the sound for the next episode end.
 * Shuffle: draws from a bag that is refilled (shuffled) once every sound has played.
 * Order: the sound after the last one picked.
 */
export function pickSound(
  timer: TimerState,
  pool: PoolState,
  available: string[],
  rng: () => number = Math.random,
): Pick<TimerState, "sound" | "bag" | "last"> {
  if (available.length === 0) return { sound: null, bag: [], last: timer.last }

  if (pool.mode === "order") {
    const list = orderedPool(pool.order, available)
    const idx = timer.last ? list.indexOf(timer.last) : -1
    const sound = list[(idx + 1) % list.length]
    return { sound, bag: timer.bag, last: sound }
  }

  const avail = new Set(available)
  let bag = timer.bag.filter((h) => avail.has(h))
  if (bag.length === 0) {
    bag = shuffled(available, rng)
    // a new round should not start with the sound that just played
    if (bag.length > 1 && bag[0] === timer.last) {
      const j = 1 + Math.floor(rng() * (bag.length - 1))
      ;[bag[0], bag[j]] = [bag[j], bag[0]]
    }
  }
  const [sound, ...rest] = bag
  return { sound, bag: rest, last: sound }
}

/** Moves a sound up (-1) or down (+1) in the order-mode list. */
export function moveInOrder(pool: PoolState, available: string[], hash: string, delta: number): PoolState {
  const list = orderedPool(pool.order, available)
  const i = list.indexOf(hash)
  const j = i + delta
  if (i < 0 || j < 0 || j >= list.length) return pool
  ;[list[i], list[j]] = [list[j], list[i]]
  const avail = new Set(available)
  // keep the position of sounds whose owner is offline, at the end
  return { ...pool, order: [...list, ...pool.order.filter((h) => !avail.has(h))] }
}
