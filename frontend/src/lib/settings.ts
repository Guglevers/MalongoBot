import { GetSettings, SaveSettings } from "../../wailsjs/go/main/App"
import { store } from "../../wailsjs/go/models"
import { Observable, useValue } from "./store"

export type Settings = Omit<store.Settings, "convertValues">
export type RecentRoom = Settings["recentRooms"][number]

export const settings$ = new Observable<Settings>({
  nickname: "",
  language: "",
  volume: 0.8,
  alertDurationMs: 6000,
  defaultDurationMin: 20,
  recentRooms: [],
  turnUrl: "",
  turnUser: "",
  turnPass: "",
  obsPort: 7417,
  skipUpdateCheck: false,
})

export async function loadSettings() {
  settings$.set(await GetSettings())
}

export function useSettings(): Settings {
  return useValue(settings$)
}

export async function updateSettings(patch: Partial<Settings>) {
  const next = { ...settings$.get(), ...patch }
  settings$.set(next)
  await SaveSettings(store.Settings.createFrom(next))
}

const maxRecentRooms = 12

export async function rememberRoom(code: string, name: string) {
  const rooms = settings$.get().recentRooms.filter((r) => r.code !== code)
  const prev = settings$.get().recentRooms.find((r) => r.code === code)
  rooms.unshift({ code, name: name || prev?.name || "", lastJoined: Date.now() })
  await updateSettings({ recentRooms: rooms.slice(0, maxRecentRooms) })
}

export async function forgetRoom(code: string) {
  await updateSettings({ recentRooms: settings$.get().recentRooms.filter((r) => r.code !== code) })
}
