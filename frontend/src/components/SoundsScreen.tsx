import { useState } from "react"
import { MicIcon, Trash2Icon, UploadIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog"
import { DropZone, IconButton, PlayButton, ScreenHeader, SectionTitle } from "@/components/common"
import { RecorderDialog } from "@/components/RecorderDialog"
import { isAudioFile } from "@/lib/bytes"
import { formatSeconds, useT } from "@/lib/i18n"
import { deleteItem, importFiles, pickFiles, setAllInPool, updateItem, useLibrary, type MediaItem } from "@/lib/library"
import { session$ } from "@/lib/room/session"
import { useValue } from "@/lib/store"

export default function SoundsScreen() {
  const t = useT()
  const { sounds } = useLibrary()
  const inRoom = useValue(session$) !== null
  const [recording, setRecording] = useState(false)
  const [toDelete, setToDelete] = useState<MediaItem | null>(null)

  const added = (items: MediaItem[]) => {
    if (items.length === 1) toast.success(t("sounds.addedOne"))
    else if (items.length > 1) toast.success(t("sounds.addedMany", { n: items.length }))
  }
  const failed = (e: unknown) => toast.error(t("error.generic", { msg: String(e) }))

  const allInPool = sounds.length > 0 && sounds.every((s) => s.inPool)
  const someInPool = sounds.some((s) => s.inPool)

  return (
    <div className="flex h-dvh flex-col">
      <ScreenHeader title={t("sounds.title")} back={inRoom ? "/Room" : "/"} />

      <div className="space-y-3 p-4">
        <DropZone
          accept={isAudioFile}
          onFiles={(files) => importFiles("sound", files).then(added, failed)}
          onReject={() => toast.error(t("sounds.notAudio"))}
          onBrowse={() => pickFiles("sound").then(added, failed)}
        >
          <UploadIcon className="mb-1 size-6 text-muted-foreground" />
          <span className="font-medium">{t("sounds.drop")}</span>
          <span className="text-sm text-muted-foreground">{t("sounds.browse")}</span>
          <span className="text-xs text-muted-foreground/70">{t("sounds.formats")}</span>
        </DropZone>
        <Button variant="outline" className="w-full" onClick={() => setRecording(true)}>
          <MicIcon data-icon="inline-start" />
          {t("sounds.record")}
        </Button>
      </div>

      <div className="flex min-h-0 flex-1 flex-col border-t">
        <div className="px-4 pt-3 pb-1">
          <SectionTitle
            right={
              sounds.length > 0 && (
                <label className="flex items-center gap-2 text-xs text-muted-foreground">
                  {t("pool.selectAll")}
                  <Checkbox
                    checked={allInPool}
                    indeterminate={!allInPool && someInPool}
                    onCheckedChange={(v) => void setAllInPool(Boolean(v))}
                  />
                </label>
              )
            }
          >
            {t("sounds.yours")} ({sounds.length})
          </SectionTitle>
          {sounds.length > 0 && <p className="mt-1 text-xs text-muted-foreground">{t("sounds.inPoolHint")}</p>}
        </div>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {sounds.length === 0 && <li className="px-2 py-8 text-center text-sm text-muted-foreground">{t("sounds.empty")}</li>}
          {sounds.map((s) => (
            <SoundRow key={s.hash} sound={s} onDelete={() => setToDelete(s)} />
          ))}
        </ul>
      </div>

      <RecorderDialog open={recording} onOpenChange={setRecording} />

      <AlertDialog open={toDelete !== null} onOpenChange={(o) => !o && setToDelete(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("sounds.deleteConfirm", { name: toDelete?.name ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription>{t("sounds.deleteHint")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("common.cancel")}</AlertDialogCancel>
            <AlertDialogAction
              variant="destructive"
              onClick={() => {
                if (toDelete) void deleteItem(toDelete).catch(failed)
                setToDelete(null)
              }}
            >
              {t("common.delete")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  )
}

function SoundRow({ sound, onDelete }: { sound: MediaItem; onDelete: () => void }) {
  const t = useT()
  const [name, setName] = useState(sound.name)

  const commit = () => {
    const next = name.trim()
    if (next && next !== sound.name) void updateItem(sound, { name: next })
    else setName(sound.name)
  }

  return (
    <li className="group flex items-center gap-1 rounded-lg px-1 py-0.5 hover:bg-muted/40">
      <PlayButton hash={sound.hash} />
      <Input
        aria-label={t("sounds.rename")}
        value={name}
        maxLength={60}
        onChange={(e) => setName(e.target.value)}
        onBlur={commit}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        className="h-7 min-w-0 flex-1 border-transparent bg-transparent px-1.5 shadow-none hover:border-input focus-visible:border-ring dark:bg-transparent"
      />
      <span className="w-10 text-right text-xs text-muted-foreground tabular-nums">{formatSeconds(sound.durationMs)}</span>
      <label className="flex items-center px-1.5" title={t("sounds.inPool")}>
        <Checkbox
          aria-label={t("sounds.inPool")}
          checked={sound.inPool}
          onCheckedChange={(v) => void updateItem(sound, { inPool: Boolean(v) })}
        />
      </label>
      <IconButton label={t("common.delete")} onClick={onDelete} className="text-muted-foreground hover:text-destructive">
        <Trash2Icon />
      </IconButton>
    </li>
  )
}
