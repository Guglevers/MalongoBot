import { useEffect, useRef, useState } from "react"
import { CircleIcon, SquareIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { formatClock, currentLang, useT } from "@/lib/i18n"
import { importBlob } from "@/lib/library"

const maxRecordMs = 30_000

type State =
  | { kind: "idle" }
  | { kind: "recording"; startedAt: number }
  | { kind: "done"; blob: Blob; url: string }

export function RecorderDialog({ open, onOpenChange }: { open: boolean; onOpenChange: (open: boolean) => void }) {
  const t = useT()
  const [state, setState] = useState<State>({ kind: "idle" })
  const [name, setName] = useState("")
  const [, tick] = useState(0)
  const recorder = useRef<MediaRecorder | null>(null)

  const release = () => {
    const r = recorder.current
    recorder.current = null
    if (r && r.state !== "inactive") r.stop()
    r?.stream.getTracks().forEach((tr) => tr.stop())
  }

  useEffect(() => {
    if (!open) {
      release()
      setState((s) => {
        if (s.kind === "done") URL.revokeObjectURL(s.url)
        return { kind: "idle" }
      })
    }
  }, [open])

  useEffect(() => {
    if (state.kind !== "recording") return
    const id = setInterval(() => {
      tick((n) => n + 1)
      if (Date.now() - state.startedAt >= maxRecordMs) recorder.current?.stop()
    }, 200)
    return () => clearInterval(id)
  }, [state])

  const start = async () => {
    let stream: MediaStream
    try {
      stream = await navigator.mediaDevices.getUserMedia({ audio: { echoCancellation: false, noiseSuppression: true } })
    } catch {
      toast.error(t("rec.noMic"))
      return
    }
    const mime = MediaRecorder.isTypeSupported("audio/webm;codecs=opus") ? "audio/webm;codecs=opus" : ""
    const rec = new MediaRecorder(stream, mime ? { mimeType: mime } : undefined)
    const chunks: Blob[] = []
    rec.ondataavailable = (e) => e.data.size && chunks.push(e.data)
    rec.onstop = () => {
      stream.getTracks().forEach((tr) => tr.stop())
      if (recorder.current !== rec) return
      recorder.current = null
      const blob = new Blob(chunks, { type: rec.mimeType || "audio/webm" })
      setState({ kind: "done", blob, url: URL.createObjectURL(blob) })
    }
    recorder.current = rec
    rec.start()
    setState({ kind: "recording", startedAt: Date.now() })
    if (!name) {
      const date = new Date().toLocaleString(currentLang() === "pt" ? "pt-BR" : "en", { dateStyle: "short", timeStyle: "short" })
      setName(t("rec.defaultName", { date }))
    }
  }

  const save = async () => {
    if (state.kind !== "done") return
    try {
      await importBlob("sound", name.trim() || "rec", state.blob)
      toast.success(t("sounds.addedOne"))
      setName("")
      onOpenChange(false)
    } catch (e) {
      toast.error(t("error.generic", { msg: String(e) }))
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{t("rec.title")}</DialogTitle>
          <DialogDescription>{t("rec.max")}</DialogDescription>
        </DialogHeader>

        <div className="flex flex-col items-center gap-3 py-2">
          {state.kind === "recording" ? (
            <>
              <div className="flex items-center gap-2 text-sm">
                <span className="size-2.5 animate-pulse rounded-full bg-red-500" />
                {t("rec.recording", { time: formatClock(Date.now() - state.startedAt) })}
              </div>
              <Button variant="destructive" onClick={() => recorder.current?.stop()}>
                <SquareIcon data-icon="inline-start" />
                {t("rec.stop")}
              </Button>
            </>
          ) : state.kind === "done" ? (
            <>
              <audio src={state.url} controls className="w-full" />
              <Button variant="outline" size="sm" onClick={() => void start()}>
                <CircleIcon data-icon="inline-start" className="fill-red-500 text-red-500" />
                {t("rec.again")}
              </Button>
            </>
          ) : (
            <Button size="lg" onClick={() => void start()}>
              <CircleIcon data-icon="inline-start" className="fill-red-500 text-red-500" />
              {t("rec.start")}
            </Button>
          )}
        </div>

        {state.kind === "done" && (
          <Field>
            <FieldLabel htmlFor="rec-name">{t("rec.name")}</FieldLabel>
            <Input id="rec-name" maxLength={60} value={name} onChange={(e) => setName(e.target.value)} />
          </Field>
        )}

        <DialogFooter>
          <Button disabled={state.kind !== "done"} onClick={() => void save()}>
            {t("rec.save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}
