import { cn } from "cn"
import { CopyIcon, FileDownIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { SectionTitle } from "@/components/common"
import { SaveTextFile } from "../../../wailsjs/go/main/App"
import { ClipboardSetText } from "../../../wailsjs/runtime/runtime"
import { useT } from "@/lib/i18n"
import { clockTime, describe, sessionStem, summarize, summaryLine, toCSV, toText } from "@/lib/room/log"
import type { RoomSnapshot } from "@/lib/room/session"

export function LogPanel({ snap }: { snap: RoomSnapshot }) {
  const t = useT()
  const events = snap.log
  const episodes = summarize(events)
  const room = { name: snap.meta.name, code: snap.code }
  const stem = sessionStem(snap.code, events[0]?.at)
  const failed = (e: unknown) => toast.error(t("error.generic", { msg: String(e) }))

  const save = (ext: "txt" | "csv") =>
    SaveTextFile(`MalongoBot_${stem}.${ext}`, ext === "txt" ? toText(events, room) : toCSV(events))
      .then((saved) => saved && toast.success(t("log.saved")), failed)

  return (
    <div className="space-y-4 p-3">
      <p className="text-xs text-muted-foreground">{t("log.hint")}</p>

      {events.length === 0 ? (
        <p className="rounded-xl border border-dashed p-6 text-center text-sm text-muted-foreground">{t("log.empty")}</p>
      ) : (
        <>
          <section className="space-y-2">
            <SectionTitle>{t("log.episodes")}</SectionTitle>
            <ul className="divide-y rounded-xl border text-sm">
              {episodes.map((ep, i) => (
                <li key={i} className={cn("px-3 py-2", !ep.end && "bg-brand/10")}>
                  {summaryLine(ep)}
                </li>
              ))}
            </ul>
          </section>

          <section className="space-y-2">
            <SectionTitle>{t("log.events")}</SectionTitle>
            <ul className="space-y-0.5 font-mono text-xs">
              {events.map((e, i) => (
                <li key={i} className="flex gap-3 px-1">
                  <span className="text-muted-foreground">{clockTime(e.at)}</span>
                  <span className="min-w-0 flex-1 truncate font-sans">
                    {describe(e)}
                    {e.actor && <span className="text-muted-foreground"> · {e.actor}</span>}
                  </span>
                </li>
              ))}
            </ul>
          </section>

          <div className="flex gap-2">
            <Button variant="outline" className="flex-1" onClick={() => void save("txt")}>
              <FileDownIcon data-icon="inline-start" />
              {t("log.exportTxt")}
            </Button>
            <Button variant="outline" className="flex-1" onClick={() => void save("csv")}>
              <FileDownIcon data-icon="inline-start" />
              {t("log.exportCsv")}
            </Button>
            <Button
              variant="outline"
              onClick={() => ClipboardSetText(toText(events, room)).then(() => toast.success(t("log.copied")), failed)}
            >
              <CopyIcon data-icon="inline-start" />
              {t("log.copy")}
            </Button>
          </div>
        </>
      )}
    </div>
  )
}
