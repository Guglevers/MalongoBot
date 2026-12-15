import { useState, type ReactNode } from "react"
import { useNavigate } from "react-router-dom"
import { ArrowLeftIcon, PauseIcon, PlayIcon } from "lucide-react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Tooltip, TooltipContent, TooltipTrigger } from "@/components/ui/tooltip"
import { playSound, playing$, stopSound } from "@/lib/audio"
import { useT } from "@/lib/i18n"
import { useValue } from "@/lib/store"

export function ScreenHeader({ title, back = "/", onBack, right }: {
  title: ReactNode
  back?: string
  onBack?: () => void
  right?: ReactNode
}) {
  const navigate = useNavigate()
  const t = useT()
  return (
    <header className="flex items-center gap-2 border-b px-3 py-2.5">
      <IconButton label={t("common.back")} onClick={onBack ?? (() => navigate(back))}>
        <ArrowLeftIcon />
      </IconButton>
      <h1 className="min-w-0 flex-1 truncate text-base font-semibold">{title}</h1>
      {right}
    </header>
  )
}

/** Icon-only button with a tooltip (and the same text as its accessible name). */
export function IconButton({ label, children, className, ...props }: {
  label: string
  children: ReactNode
  className?: string
  onClick?: () => void
  disabled?: boolean
  variant?: "ghost" | "outline" | "secondary" | "default" | "destructive"
}) {
  return (
    <Tooltip>
      <TooltipTrigger
        render={
          <Button size="icon-sm" variant={props.variant ?? "ghost"} aria-label={label} className={className} onClick={props.onClick} disabled={props.disabled}>
            {children}
          </Button>
        }
      />
      <TooltipContent>{label}</TooltipContent>
    </Tooltip>
  )
}

/** Play/stop toggle for a stored sound (null = default chime). */
export function PlayButton({ hash, before }: { hash: string | null; before?: () => Promise<void> }) {
  const t = useT()
  const playing = useValue(playing$)
  const key = hash ?? "default"
  const active = playing === key
  return (
    <IconButton
      label={active ? t("sounds.stop") : t("sounds.play")}
      onClick={async () => {
        if (active) return stopSound()
        await before?.()
        await playSound(hash)
      }}
    >
      {active ? <PauseIcon /> : <PlayIcon />}
    </IconButton>
  )
}

/** A dashed area that accepts dropped files (and opens a picker when clicked). */
export function DropZone({ accept, onFiles, onReject, onBrowse, children, className }: {
  accept: (f: File) => boolean
  onFiles: (files: File[]) => void
  onReject?: () => void
  onBrowse?: () => void
  children: ReactNode
  className?: string
}) {
  const [over, setOver] = useState(false)
  return (
    <button
      type="button"
      onClick={onBrowse}
      onDragOver={(e) => {
        e.preventDefault()
        setOver(true)
      }}
      onDragLeave={() => setOver(false)}
      onDrop={(e) => {
        e.preventDefault()
        setOver(false)
        const files = Array.from(e.dataTransfer.files)
        const ok = files.filter(accept)
        if (ok.length) onFiles(ok)
        if (ok.length < files.length) onReject?.()
      }}
      className={cn(
        "flex w-full flex-col items-center justify-center gap-1 rounded-xl border-2 border-dashed p-5 text-center transition-colors",
        over ? "border-brand bg-brand/10" : "border-border hover:border-muted-foreground/50 hover:bg-muted/30",
        className,
      )}
    >
      {children}
    </button>
  )
}

export function SectionTitle({ children, right }: { children: ReactNode; right?: ReactNode }) {
  return (
    <div className="flex items-center justify-between gap-2">
      <h2 className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{children}</h2>
      {right}
    </div>
  )
}
