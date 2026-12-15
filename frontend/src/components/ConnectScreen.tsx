import { useState } from "react"
import { useNavigate } from "react-router-dom"
import { ChevronRightIcon, MusicIcon, PlusIcon, SettingsIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog"
import { Field, FieldLabel } from "@/components/ui/field"
import { IconButton } from "@/components/common"
import { DurationPicker } from "@/components/room/DurationPicker"
import { mediaUrl } from "@/lib/bytes"
import { formatRelative, useT } from "@/lib/i18n"
import { forgetRoom, useSettings } from "@/lib/settings"
import { newRoomCode, parseRoomCode } from "@/lib/room/code"
import { enterRoom } from "@/lib/room/session"

const ConnectScreen = () => {
    const t = useT()
    const navigate = useNavigate()
    const settings = useSettings()
    const [code, setCode] = useState("")
    const [creating, setCreating] = useState(false)
    const [busy, setBusy] = useState(false)

    const join = async (roomCode: string, create?: { name: string; durationMs: number }) => {
        setBusy(true)
        try {
            await enterRoom(roomCode, create)
            navigate("/Room")
        } catch (e) {
            toast.error(t("error.generic", { msg: String(e) }))
        } finally {
            setBusy(false)
        }
    }

    const joinTyped = () => {
        const parsed = parseRoomCode(code)
        if (!parsed) return toast.error(t("home.invalidCode"))
        void join(parsed)
    }

    return (
        <div className="flex min-h-dvh flex-col">
            <header className="flex items-center gap-2 px-4 pt-4">
                <img src={mediaUrl(null)} alt="" className="size-8" />
                <h1 className="flex-1 text-2xl font-semibold">{t("home.title")}</h1>
                <IconButton label={t("home.settings")} onClick={() => navigate("/Settings")}>
                    <SettingsIcon />
                </IconButton>
            </header>

            <form
                className="flex gap-2 px-4 pt-4"
                onSubmit={(e) => {
                    e.preventDefault()
                    joinTyped()
                }}
            >
                <Input
                    value={code}
                    onChange={(e) => setCode(e.target.value)}
                    placeholder={t("home.codePlaceholder")}
                    className="font-mono uppercase placeholder:font-sans placeholder:normal-case"
                    maxLength={20}
                />
                <Button type="submit" variant="secondary" disabled={busy || !code.trim()}>
                    {t("home.join")}
                </Button>
            </form>

            <ul className="flex-1 space-y-1 overflow-y-auto px-2 pt-3">
                {settings.recentRooms.length === 0 && (
                    <li className="px-4 py-10 text-center text-sm text-muted-foreground">{t("home.empty")}</li>
                )}
                {settings.recentRooms.map((room) => (
                    <li key={room.code} className="group flex items-center rounded-lg hover:bg-muted/50">
                        <button
                            className="flex min-w-0 flex-1 items-center gap-3 px-3 py-2.5 text-left"
                            disabled={busy}
                            onClick={() => void join(room.code)}
                        >
                            <div className="min-w-0 flex-1">
                                <div className="truncate text-base font-medium">{room.name || t("room.untitled")}</div>
                                <div className="truncate text-xs text-muted-foreground">
                                    <span className="font-mono">{room.code}</span> · {formatRelative(room.lastJoined)}
                                </div>
                            </div>
                            <ChevronRightIcon className="size-4 text-muted-foreground" />
                        </button>
                        <IconButton
                            label={t("home.forget")}
                            className="mr-1 opacity-0 group-hover:opacity-100 focus-visible:opacity-100"
                            onClick={() => void forgetRoom(room.code)}
                        >
                            <XIcon />
                        </IconButton>
                    </li>
                ))}
            </ul>

            <div className="flex gap-3 border-t p-4">
                <Button variant="outline" size="lg" className="flex-1" onClick={() => navigate("/Sounds")}>
                    <MusicIcon data-icon="inline-start" />
                    {t("home.addSounds")}
                </Button>
                <Button size="lg" className="flex-1" disabled={busy} onClick={() => setCreating(true)}>
                    <PlusIcon data-icon="inline-start" />
                    {t("home.createRoom")}
                </Button>
            </div>

            <CreateRoomDialog
                open={creating}
                onOpenChange={setCreating}
                defaultMinutes={settings.defaultDurationMin}
                onCreate={(name, durationMs) => {
                    setCreating(false)
                    void join(newRoomCode(), { name, durationMs })
                }}
            />
        </div>
    )
}

function CreateRoomDialog({ open, onOpenChange, defaultMinutes, onCreate }: {
    open: boolean
    onOpenChange: (open: boolean) => void
    defaultMinutes: number
    onCreate: (name: string, durationMs: number) => void
}) {
    const t = useT()
    const [name, setName] = useState("")
    const [durationMs, setDurationMs] = useState(defaultMinutes * 60_000)

    return (
        <Dialog open={open} onOpenChange={onOpenChange}>
            <DialogContent>
                <form
                    className="space-y-4"
                    onSubmit={(e) => {
                        e.preventDefault()
                        onCreate(name.trim(), durationMs)
                    }}
                >
                    <DialogHeader>
                        <DialogTitle>{t("create.title")}</DialogTitle>
                    </DialogHeader>
                    <Field>
                        <FieldLabel htmlFor="room-name">{t("create.name")}</FieldLabel>
                        <Input
                            id="room-name"
                            autoFocus
                            maxLength={40}
                            value={name}
                            placeholder={t("create.namePlaceholder")}
                            onChange={(e) => setName(e.target.value)}
                        />
                    </Field>
                    <Field>
                        <FieldLabel>{t("create.duration")}</FieldLabel>
                        <DurationPicker valueMs={durationMs} onChange={setDurationMs} />
                    </Field>
                    <DialogFooter>
                        <Button type="submit">{t("create.submit")}</Button>
                    </DialogFooter>
                </form>
            </DialogContent>
        </Dialog>
    )
}

export default ConnectScreen
