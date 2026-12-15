// Session log: when each episode started, paused and ended, kept by every
// participant for their own recording, to help cut the video afterwards.

import { currentLang, formatClock, t } from "../i18n"

export type LogKind = "start" | "pause" | "resume" | "reset" | "end"

export type LogEvent = {
  at: number // wall clock, ms
  kind: LogKind
  episode: number
  actor: string
}

export type EpisodeSummary = {
  episode: number
  start: number
  end: number | null
  pausedMs: number
  pauses: number
  reset: boolean
}

export function summarize(events: LogEvent[]): EpisodeSummary[] {
  const out: EpisodeSummary[] = []
  let cur: EpisodeSummary | null = null
  let pausedAt: number | null = null
  for (const e of events) {
    if (e.kind === "start") {
      cur = { episode: e.episode, start: e.at, end: null, pausedMs: 0, pauses: 0, reset: false }
      out.push(cur)
      pausedAt = null
      continue
    }
    if (!cur) continue
    if (e.kind === "pause") {
      pausedAt = e.at
      cur.pauses++
    } else if (e.kind === "resume" && pausedAt !== null) {
      cur.pausedMs += e.at - pausedAt
      pausedAt = null
    } else if (e.kind === "end" || e.kind === "reset") {
      if (pausedAt !== null) cur.pausedMs += e.at - pausedAt
      cur.end = e.at
      cur.reset = e.kind === "reset"
      cur = null
      pausedAt = null
    }
  }
  return out
}

const locale = () => (currentLang() === "pt" ? "pt-BR" : "en")
export const clockTime = (ms: number) => new Date(ms).toLocaleTimeString(locale(), { hour12: false })
const longClock = (ms: number) => {
  const s = Math.max(0, Math.round(ms / 1000))
  return [Math.floor(s / 3600), Math.floor((s % 3600) / 60), s % 60].map((n) => String(n).padStart(2, "0")).join(":")
}

export function describe(e: LogEvent): string {
  switch (e.kind) {
    case "start": return t("log.ev.start", { n: e.episode })
    case "pause": return t("log.ev.pause")
    case "resume": return t("log.ev.resume")
    case "reset": return t("log.ev.reset", { n: e.episode })
    case "end": return t("log.ev.end", { n: e.episode })
  }
}

/** Elapsed time rounded to the nearest second (formatClock rounds up, which suits countdowns). */
const elapsed = (ms: number) => formatClock(Math.round(ms / 1000) * 1000)

export function summaryLine(s: EpisodeSummary): string {
  const range = `${clockTime(s.start)} → ${s.end ? clockTime(s.end) : t("log.inProgress")}`
  const parts = [t("timer.episode", { n: s.episode }), range]
  if (s.end) parts.push(t("log.length", { time: elapsed(s.end - s.start - s.pausedMs) }))
  if (s.pauses) parts.push(s.pauses === 1 ? t("log.pausesOne", { time: elapsed(s.pausedMs) }) : t("log.pausesMany", { n: s.pauses, time: elapsed(s.pausedMs) }))
  if (s.reset) parts.push(t("log.reset"))
  return parts.join("  ·  ")
}

export function toText(events: LogEvent[], room: { name: string; code: string }): string {
  const first = events[0]?.at ?? Date.now()
  const lines = [
    t("log.title"),
    `${t("log.room")}: ${room.name || t("room.untitled")} (${room.code})`,
    `${t("log.date")}: ${new Date(first).toLocaleDateString(locale())}`,
    "",
    t("log.episodes"),
    ...summarize(events).map(summaryLine),
    "",
    t("log.events"),
    ...events.map((e) => `${clockTime(e.at)}  +${longClock(e.at - first)}  ${describe(e)}${e.actor ? ` (${e.actor})` : ""}`),
  ]
  return lines.join("\r\n") + "\r\n"
}

export function toCSV(events: LogEvent[]): string {
  const first = events[0]?.at ?? Date.now()
  const esc = (v: string | number) => (/[",\n]/.test(String(v)) ? `"${String(v).replace(/"/g, '""')}"` : String(v))
  const rows = [["time", "elapsed", "episode", "event", "by"].join(",")]
  for (const e of events) {
    rows.push([new Date(e.at).toISOString(), longClock(e.at - first), e.episode, e.kind, e.actor].map(esc).join(","))
  }
  return rows.join("\r\n") + "\r\n"
}

/** File name stem for this session's files: 2026-12-15_14-02_K7QF-9XMB-2HTD */
export function sessionStem(code: string, at = Date.now()): string {
  const d = new Date(at)
  const p = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${p(d.getMonth() + 1)}-${p(d.getDate())}_${p(d.getHours())}-${p(d.getMinutes())}_${code}`
}
