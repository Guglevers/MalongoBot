import {
  DeleteMedia,
  GetLibrary,
  ImportMedia,
  PickAndImport,
  SetPoolAll,
  UpdateMedia,
} from "../../wailsjs/go/main/App"
import { store } from "../../wailsjs/go/models"
import { measureDuration } from "./audio"
import { guessMime, mediaUrl, toBase64 } from "./bytes"
import { Observable, useValue } from "./store"

export type MediaItem = store.MediaItem
export type MediaKind = "sound" | "logo"

export const library$ = new Observable<{ sounds: MediaItem[]; logos: MediaItem[] }>({ sounds: [], logos: [] })

export function useLibrary() {
  return useValue(library$)
}

export async function refreshLibrary() {
  const lib = await GetLibrary()
  library$.set({ sounds: lib.sounds ?? [], logos: lib.logos ?? [] })
  void fillDurations()
}

/** Measures sounds imported without a known duration (done once, then saved). */
async function fillDurations() {
  for (const s of library$.get().sounds.filter((s) => !s.durationMs)) {
    try {
      const data = await (await fetch(mediaUrl(s.hash))).arrayBuffer()
      const durationMs = await measureDuration(data)
      if (durationMs > 0) {
        await UpdateMedia(store.MediaItem.createFrom({ ...s, durationMs }))
        patchItem(s.hash, { durationMs })
      }
    } catch {
      // not fatal: the duration is only shown as a hint
    }
  }
}

function patchItem(hash: string, patch: Partial<MediaItem>) {
  const { sounds, logos } = library$.get()
  const upd = (list: MediaItem[]) => list.map((it) => (it.hash === hash ? store.MediaItem.createFrom({ ...it, ...patch }) : it))
  library$.set({ sounds: upd(sounds), logos: upd(logos) })
}

export async function importFiles(kind: MediaKind, files: File[]): Promise<MediaItem[]> {
  const out: MediaItem[] = []
  for (const f of files) {
    const data = await f.arrayBuffer()
    const label = f.name.replace(/\.[^.]+$/, "")
    out.push(await ImportMedia(kind, label, guessMime(f), toBase64(data)))
  }
  await refreshLibrary()
  return out
}

export async function importBlob(kind: MediaKind, name: string, blob: Blob): Promise<MediaItem> {
  const data = await blob.arrayBuffer()
  const item = await ImportMedia(kind, name, blob.type, toBase64(data))
  await refreshLibrary()
  return item
}

export async function pickFiles(kind: MediaKind): Promise<MediaItem[]> {
  const items = await PickAndImport(kind)
  await refreshLibrary()
  return items ?? []
}

export async function updateItem(item: MediaItem, patch: Partial<MediaItem>) {
  const next = store.MediaItem.createFrom({ ...item, ...patch })
  patchItem(item.hash, patch)
  await UpdateMedia(next)
}

export async function setAllInPool(inPool: boolean) {
  const { sounds, logos } = library$.get()
  library$.set({ sounds: sounds.map((s) => store.MediaItem.createFrom({ ...s, inPool })), logos })
  await SetPoolAll(inPool)
}

export async function deleteItem(item: MediaItem) {
  await DeleteMedia(item.kind, item.hash)
  await refreshLibrary()
}
