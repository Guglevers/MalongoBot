// Helpers to move binary data across the Wails bridge, which only carries JSON.

export function toBase64(data: ArrayBuffer | Uint8Array): string {
  const bytes = data instanceof Uint8Array ? data : new Uint8Array(data)
  let s = ""
  for (let i = 0; i < bytes.length; i += 0x8000) {
    s += String.fromCharCode(...bytes.subarray(i, i + 0x8000))
  }
  return btoa(s)
}

export function isHash(v: unknown): v is string {
  return typeof v === "string" && /^[0-9a-f]{64}$/.test(v)
}

/** URL the Go media middleware serves a stored file at. */
export function mediaUrl(hash: string | null | undefined): string {
  return hash ? `/media/${hash}` : "/media/default-logo"
}

const audioExt = /\.(mp3|wav|ogg|oga|opus|m4a|aac|flac|webm)$/i
const imageExt = /\.(png|jpe?g|gif|webp)$/i

export function isAudioFile(f: File): boolean {
  return f.type.startsWith("audio/") || audioExt.test(f.name)
}

export function isImageFile(f: File): boolean {
  return /^image\/(png|jpeg|gif|webp)$/.test(f.type) || imageExt.test(f.name)
}

export function guessMime(f: File): string {
  if (f.type) return f.type
  const ext = f.name.split(".").pop()?.toLowerCase()
  const map: Record<string, string> = {
    mp3: "audio/mpeg", wav: "audio/wav", ogg: "audio/ogg", oga: "audio/ogg", opus: "audio/ogg",
    m4a: "audio/mp4", aac: "audio/mp4", flac: "audio/flac", webm: "audio/webm",
    png: "image/png", jpg: "image/jpeg", jpeg: "image/jpeg", gif: "image/gif", webp: "image/webp",
  }
  return (ext && map[ext]) || "application/octet-stream"
}
