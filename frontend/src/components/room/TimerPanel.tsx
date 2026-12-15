import { useEffect, useState } from "react"
import { cn } from "cn"
import { MinusIcon, PauseIcon, PlayIcon, PlusIcon, RotateCcwIcon, ShuffleIcon, SkipForwardIcon, UsersIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { IconButton, PlayButton, SectionTitle } from "@/components/common"
import { DurationPicker } from "@/components/room/DurationPicker"
import { formatClock, useT, type Key } from "@/lib/i18n"
import { phase, remaining } from "@/lib/room/model"
import type { RoomSession, RoomSnapshot } from "@/lib/room/session"

/** Room time, refreshed a few times per second. */
export function useRoomNow(session: RoomSession, everyMs = 200): number {
  const [now, setNow] = useState(() => session.now())
  useEffect(() => {
    const id = setInterval(() => setNow(session.now()), everyMs)
    return () => clearInterval(id)
  }, [session, everyMs])
  return now
}

export function TimerPanel({ session, snap, onCopyCode }: { session: RoomSession; snap: RoomSnapshot; onCopyCode: () => void }) {
  const t = useT()
  const now = useRoomNow(session)
  const tm = snap.timer
  const ph = phase(tm, now)
  const left = remaining(tm, now)
  const progress = tm.durationMs > 0 ? Math.min(1, 1 - left / tm.durationMs) : 0

  const run = (p: Promise<unknown>) => p.catch((e) => toast.error(t("error.generic", { msg: String(e) })))

  const status =
    ph === "ended" ? t("timer.ended")
      : ph === "paused" ? t("timer.paused")
        : ph === "running" ? t("timer.running")
          : t("timer.ready")
  const byLine = tm.actor && tm.action !== "none" ? t(`timer.by.${tm.action}` as Key, { name: tm.actor }) : ""

  return (
    <div className="space-y-4 p-3">
      <section
        className={cn(
          "relative overflow-hidden rounded-2xl border bg-card px-4 pt-4 pb-5 text-center transition-colors",
          ph === "ended" && "border-brand/60 bg-brand/10",
        )}
      >
        <div className="flex items-center justify-between text-sm">
          <EpisodeControl
            episode={tm.episode}
            editable={ph === "idle"}
            onChange={(n) => run(session.setEpisode(n))}
          />
          <span className={cn("text-xs font-medium", ph === "ended" ? "text-brand" : "text-muted-foreground")}>{status}</span>
        </div>

        <div
          className={cn(
            "py-3 font-mono text-6xl font-semibold tracking-tight tabular-nums",
            ph === "ended" && "animate-pulse text-brand",
            ph === "paused" && "text-muted-foreground",
          )}
        >
          {formatClock(left)}
        </div>

        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className={cn("h-full rounded-full bg-brand transition-[width] duration-200 ease-linear", ph === "paused" && "bg-muted-foreground")}
            style={{ width: `${progress * 100}%` }}
          />
        </div>
        <p className="mt-2 h-4 text-xs text-muted-foreground">{byLine}</p>
      </section>

      <Controls session={session} snap={snap} phase={ph} run={run} />

      {(ph === "idle" || ph === "ended") && (
        <div className="space-y-2">
          <SectionTitle>{t("timer.duration")}</SectionTitle>
          <DurationPicker valueMs={tm.durationMs} onChange={(ms) => run(session.setDuration(ms))} />
        </div>
      )}

      <EndSound session={session} snap={snap} run={run} />

      <Participants snap={snap} onCopyCode={onCopyCode} />
    </div>
  )
}

function Controls({ session, snap, phase: ph, run }: {
  session: RoomSession
  snap: RoomSnapshot
  phase: ReturnType<typeof phase>
  run: (p: Promise<unknown>) => void
}) {
  const t = useT()
  const tm = snap.timer
  const big = "h-11 flex-1 text-base"

  if (ph === "idle") {
    return (
      <div className="flex gap-2">
        <Button className={big} onClick={() => run(session.start())}>
          <PlayIcon data-icon="inline-start" />
          {t("timer.start", { n: tm.episode })}
        </Button>
        {tm.episode > 1 && (
          <IconButton label={t("timer.startOver")} variant="outline" className="size-11" onClick={() => run(session.startOver())}>
            <RotateCcwIcon />
          </IconButton>
        )}
      </div>
    )
  }
  if (ph === "ended") {
    return (
      <div className="flex gap-2">
        <Button className={cn(big, "bg-brand text-brand-foreground hover:bg-brand/85")} onClick={() => run(session.next())}>
          <SkipForwardIcon data-icon="inline-start" />
          {t("timer.next")} ({tm.episode + 1})
        </Button>
        <IconButton label={t("timer.reset")} variant="outline" className="size-11" onClick={() => run(session.reset())}>
          <RotateCcwIcon />
        </IconButton>
      </div>
    )
  }
  return (
    <div className="flex gap-2">
      {ph === "running" ? (
        <Button variant="secondary" className={big} onClick={() => run(session.pause())}>
          <PauseIcon data-icon="inline-start" />
          {t("timer.pause")}
        </Button>
      ) : (
        <Button className={big} onClick={() => run(session.resume())}>
          <PlayIcon data-icon="inline-start" />
          {t("timer.resume")}
        </Button>
      )}
      <Button variant="outline" className="h-11" onClick={() => run(session.reset())}>
        <RotateCcwIcon data-icon="inline-start" />
        {t("timer.reset")}
      </Button>
    </div>
  )
}

function EpisodeControl({ episode, editable, onChange }: { episode: number; editable: boolean; onChange: (n: number) => void }) {
  const t = useT()
  return (
    <div className="flex items-center gap-0.5">
      {editable && (
        <IconButton label="-1" className="size-6" disabled={episode <= 1} onClick={() => onChange(episode - 1)}>
          <MinusIcon className="size-3.5" />
        </IconButton>
      )}
      <span className="px-1 font-medium">{t("timer.episode", { n: episode })}</span>
      {editable && (
        <IconButton label="+1" className="size-6" onClick={() => onChange(episode + 1)}>
          <PlusIcon className="size-3.5" />
        </IconButton>
      )}
    </div>
  )
}

/** Which sound plays when this episode ends, with preview and re-draw. */
export function EndSound({ session, snap, run }: { session: RoomSession; snap: RoomSnapshot; run: (p: Promise<unknown>) => void }) {
  const t = useT()
  const tm = snap.timer
  const entry = tm.sound ? snap.available.find((e) => e.hash === tm.sound) : undefined
  const order = snap.pool.mode === "order"

  let label: React.ReactNode
  if (tm.status === "idle") label = <span className="text-muted-foreground">{snap.available.length ? t("timer.soundAtStart") : t("timer.defaultSound")}</span>
  else if (!tm.sound) label = t("timer.defaultSound")
  else
    label = (
      <>
        <span className="font-medium">{entry?.name ?? "…"}</span>
        {entry && <span className="text-muted-foreground"> · {t("timer.from", { name: entry.ownerName })}</span>}
      </>
    )

  return (
    <div className="flex items-center gap-1 rounded-xl border px-3 py-2">
      <div className="min-w-0 flex-1">
        <div className="text-xs text-muted-foreground">{t("timer.endSound")}</div>
        <div className="truncate text-sm">{label}</div>
      </div>
      {tm.status !== "idle" && <PlayButton hash={tm.sound} before={entry ? () => session.fetchSound(entry) : undefined} />}
      {tm.status !== "idle" && snap.available.length > 1 && (
        <IconButton label={order ? t("timer.skip") : t("timer.reroll")} onClick={() => run(session.reroll())}>
          {order ? <SkipForwardIcon /> : <ShuffleIcon />}
        </IconButton>
      )}
    </div>
  )
}

function Participants({ snap, onCopyCode }: { snap: RoomSnapshot; onCopyCode: () => void }) {
  const t = useT()
  return (
    <section className="space-y-2">
      <SectionTitle>
        <span className="inline-flex items-center gap-1.5">
          <UsersIcon className="size-3.5" /> {t("room.participants")} ({snap.participants.length})
        </span>
      </SectionTitle>
      <ul className="divide-y rounded-xl border">
        {snap.participants.map((p) => (
          <li key={p.userId} className="flex items-center gap-2 px-3 py-2 text-sm">
            <span className={cn("size-2 rounded-full", p.self || p.rttMs !== null ? "bg-emerald-500" : "bg-amber-500")} />
            <span className="min-w-0 flex-1 truncate">
              {p.name}
              {p.self && <span className="text-muted-foreground"> ({t("common.you")})</span>}
            </span>
            <span className="text-xs text-muted-foreground">
              {p.soundCount === 1 ? t("room.soundsOne") : t("room.soundsMany", { n: p.soundCount })}
            </span>
            {!p.self && p.rttMs !== null && <span className="w-12 text-right text-xs text-muted-foreground tabular-nums">{p.rttMs} ms</span>}
          </li>
        ))}
      </ul>
      {!snap.connected && (
        <div className="rounded-xl border border-dashed p-3 text-center text-sm">
          <p className="text-muted-foreground">{t("room.waiting")}</p>
          <p className="mt-1 text-muted-foreground">{t("room.shareCode")}</p>
          <button onClick={onCopyCode} className="mt-1 font-mono text-base font-semibold tracking-wider hover:text-brand">
            {snap.code}
          </button>
        </div>
      )}
    </section>
  )
}
