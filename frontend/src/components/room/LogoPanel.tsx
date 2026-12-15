import { useState } from "react"
import { cn } from "cn"
import { BellRingIcon, ImagePlusIcon, RadioIcon, Trash2Icon } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { DropZone, IconButton, SectionTitle } from "@/components/common"
import { isImageFile, mediaUrl } from "@/lib/bytes"
import { useT } from "@/lib/i18n"
import { deleteItem, importFiles, pickFiles, useLibrary, type MediaItem } from "@/lib/library"
import type { RoomSession, RoomSnapshot } from "@/lib/room/session"

/** An <img> of a stored file that falls back to the default logo while the file is not here yet. */
function LogoImage({ hash, className }: { hash: string | null; className?: string }) {
  const [failed, setFailed] = useState<string | null>(null)
  const src = hash && failed !== hash ? mediaUrl(hash) : mediaUrl(null)
  return <img src={src} alt="" draggable={false} onError={() => setFailed(hash)} className={cn("object-contain", className)} />
}

export function LogoPanel({ session, snap }: { session: RoomSession; snap: RoomSnapshot }) {
  const t = useT()
  const { logos } = useLibrary()
  const logo = snap.logo
  const failed = (e: unknown) => toast.error(t("error.generic", { msg: String(e) }))

  const use = (item: MediaItem | null) => session.setLogo(item).catch(failed)
  const addAndUse = (items: MediaItem[]) => {
    if (items.length) void use(items[items.length - 1])
  }

  return (
    <div className="space-y-4 p-3">
      <section className="flex items-center gap-4 rounded-2xl border bg-card p-4">
        <LogoImage key={`${logo.hash}-${snap.mediaVersion}`} hash={logo.hash} className="size-24 shrink-0" />
        <div className="min-w-0 flex-1 space-y-1">
          <div className="text-xs text-muted-foreground">{t("logo.current")}</div>
          <div className="truncate font-medium">{logo.hash ? logo.name : t("logo.default")}</div>
          {logo.actor && <div className="truncate text-xs text-muted-foreground">{t("logo.setBy", { name: logo.actor })}</div>}
          <div className="flex flex-wrap gap-1.5 pt-1">
            <Button size="sm" variant="outline" onClick={() => void session.testAlert(false).catch(failed)}>
              <BellRingIcon data-icon="inline-start" />
              {t("logo.test")}
            </Button>
            {snap.connected && (
              <IconButton label={`${t("logo.test")} (${t("room.participants").toLowerCase()})`} variant="outline" onClick={() => void session.testAlert(true).catch(failed)}>
                <RadioIcon />
              </IconButton>
            )}
          </div>
        </div>
      </section>

      <p className="text-xs text-muted-foreground">{t("logo.hint")}</p>

      <section className="space-y-2">
        <SectionTitle>{t("logo.mine")}</SectionTitle>
        <div className="grid grid-cols-3 gap-2">
          <LogoTile active={!logo.hash} onClick={() => void use(null)} label={t("logo.default")}>
            <LogoImage hash={null} className="size-full" />
          </LogoTile>
          {logos.map((l) => (
            <LogoTile
              key={l.hash}
              active={logo.hash === l.hash}
              onClick={() => void use(l)}
              label={l.name}
              onDelete={() => void deleteItem(l).catch(failed)}
            >
              <LogoImage hash={l.hash} className="size-full" />
            </LogoTile>
          ))}
        </div>
      </section>

      <DropZone
        accept={isImageFile}
        onFiles={(files) => importFiles("logo", files).then(addAndUse, failed)}
        onReject={() => toast.error(t("logo.notImage"))}
        onBrowse={() => pickFiles("logo").then(addAndUse, failed)}
        className="p-4"
      >
        <ImagePlusIcon className="mb-1 size-5 text-muted-foreground" />
        <span className="text-sm font-medium">{t("logo.add")}</span>
        <span className="text-xs text-muted-foreground">{t("logo.drop")}</span>
      </DropZone>
    </div>
  )
}

function LogoTile({ active, onClick, label, onDelete, children }: {
  active: boolean
  onClick: () => void
  label: string
  onDelete?: () => void
  children: React.ReactNode
}) {
  const t = useT()
  return (
    <div className="group relative">
      <button
        onClick={onClick}
        title={label}
        className={cn(
          "flex aspect-square w-full items-center justify-center rounded-xl border bg-card p-2 transition-colors hover:bg-muted/50",
          active && "border-brand ring-2 ring-brand/40",
        )}
      >
        {children}
      </button>
      {active && <Badge className="pointer-events-none absolute bottom-1 left-1/2 -translate-x-1/2 bg-brand text-brand-foreground">{t("logo.inUse")}</Badge>}
      {onDelete && !active && (
        <IconButton label={t("common.delete")} variant="secondary" className="absolute top-1 right-1 size-6 opacity-0 group-hover:opacity-100" onClick={onDelete}>
          <Trash2Icon className="size-3.5" />
        </IconButton>
      )}
    </div>
  )
}
