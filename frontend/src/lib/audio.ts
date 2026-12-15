import { mediaUrl } from "./bytes"
import { Observable } from "./store"
import { settings$ } from "./settings"

// Playback goes through Web Audio, not <audio> elements: Chromium defers
// media elements in hidden pages, and the app is minimized behind a game
// exactly when the end-of-episode sound has to play.

/** Hash of the sound being played (or "default"), so play buttons can show a stop icon. */
export const playing$ = new Observable<string | null>(null)

let ctx: AudioContext | null = null
let currentSource: AudioBufferSourceNode | null = null
let currentToken: object | null = null
const buffers = new Map<string, Promise<AudioBuffer>>()

function audioContext(): AudioContext {
  ctx ??= new AudioContext()
  if (ctx.state === "suspended") void ctx.resume()
  return ctx
}

function loadBuffer(hash: string): Promise<AudioBuffer> {
  let p = buffers.get(hash)
  if (!p) {
    p = fetch(mediaUrl(hash))
      .then((r) => {
        if (!r.ok) throw new Error(`HTTP ${r.status}`)
        return r.arrayBuffer()
      })
      .then((data) => audioContext().decodeAudioData(data))
    p.catch(() => buffers.delete(hash)) // let a later call retry (e.g. once the file has arrived)
    buffers.set(hash, p)
  }
  return p
}

/** Decodes a sound ahead of time so it starts instantly when the episode ends. */
export async function preloadSound(hash: string | null) {
  if (!hash) return
  try {
    await loadBuffer(hash)
  } catch {
    // not here yet or not decodable: playSound falls back to the chime
  }
}

export function stopSound() {
  currentToken = null
  if (currentSource) {
    try {
      currentSource.stop()
    } catch {
      // already stopped
    }
    currentSource = null
  }
  playing$.set(null)
}

/**
 * Plays a stored sound (or the default chime when hash is null), stopping
 * whatever was playing. Falls back to the chime if the file cannot be played.
 */
export async function playSound(hash: string | null, volume = settings$.get().volume): Promise<void> {
  stopSound()
  const token = {}
  currentToken = token
  if (!hash) {
    playing$.set("default")
    playChime(volume)
    setTimeout(() => currentToken === token && playing$.set(null), 1600)
    return
  }
  playing$.set(hash)
  try {
    const buffer = await loadBuffer(hash)
    if (currentToken !== token) return // stopped or replaced while loading
    const ac = audioContext()
    const src = ac.createBufferSource()
    src.buffer = buffer
    const gain = ac.createGain()
    gain.gain.value = clampVolume(volume)
    src.connect(gain).connect(ac.destination)
    src.onended = () => {
      if (currentSource === src) {
        currentSource = null
        playing$.set(null)
      }
    }
    currentSource = src
    src.start()
  } catch {
    if (currentToken !== token) return
    playing$.set(null)
    playChime(volume)
  }
}

const clampVolume = (v: number) => Math.max(0, Math.min(1, v))

/** The default alert sound: a short three-note bell, synthesized so the app ships no audio file. */
export function playChime(volume = settings$.get().volume) {
  const ac = audioContext()
  const master = ac.createGain()
  master.gain.value = clampVolume(volume) * 0.5
  master.connect(ac.destination)
  const notes = [659.25, 880, 1108.73] // E5, A5, C#6
  notes.forEach((freq, i) => {
    const start = ac.currentTime + i * 0.16
    for (const [mult, amp] of [[1, 1], [2, 0.35], [3, 0.12]] as const) {
      const osc = ac.createOscillator()
      const g = ac.createGain()
      osc.type = "sine"
      osc.frequency.value = freq * mult
      g.gain.setValueAtTime(0, start)
      g.gain.linearRampToValueAtTime(amp * 0.6, start + 0.01)
      g.gain.exponentialRampToValueAtTime(0.0001, start + 1.2)
      osc.connect(g).connect(master)
      osc.start(start)
      osc.stop(start + 1.25)
    }
  })
}

/** Duration of an audio file in ms (decodes it: MediaRecorder WebM files report no duration). */
export async function measureDuration(data: ArrayBuffer): Promise<number> {
  try {
    const buf = await audioContext().decodeAudioData(data.slice(0))
    return Math.round(buf.duration * 1000)
  } catch {
    return 0
  }
}
