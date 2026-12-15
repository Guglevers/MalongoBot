import { useEffect, useRef, useState } from "react"
import { Navigate, useNavigate } from "react-router-dom"
import { CopyIcon, LogOutIcon, MusicIcon, SettingsIcon, WifiOffIcon, XIcon } from "lucide-react"
import { toast } from "sonner"
import { Alert, AlertAction, AlertDescription, AlertTitle } from "@/components/ui/alert"
import { Button } from "@/components/ui/button"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import { IconButton } from "@/components/common"
import { TimerPanel } from "@/components/room/TimerPanel"
import { PoolPanel } from "@/components/room/PoolPanel"
import { LogoPanel } from "@/components/room/LogoPanel"
import { LogPanel } from "@/components/room/LogPanel"
import { ClipboardSetText } from "../../wailsjs/runtime/runtime"
import { useT } from "@/lib/i18n"
import { leaveRoom, session$, type ConnectIssue, type RoomSession } from "@/lib/room/session"
import { settings$ } from "@/lib/settings"
import { useValue } from "@/lib/store"

export default function Room() {
    const session = useValue(session$)
    if (!session) return <Navigate to="/" replace />
    return <RoomView session={session} />
}

// The tab survives trips to the sounds or settings screen and back.
let lastTab = "timer"

function RoomView({ session }: { session: RoomSession }) {
    const t = useT()
    const navigate = useNavigate()
    const snap = useValue(session.snapshot$)
    const [tab, setTab] = useState(lastTab)
    useJoinLeaveToasts(session)

    useEffect(
        () =>
            session.errors$.subscribe(() => {
                const e = session.errors$.get()
                if (e) toast.error(e.message, { id: e.message })
            }),
        [session],
    )

    const copyCode = async () => {
        await ClipboardSetText(snap.code)
        toast.success(t("room.codeCopied"))
    }

    const recent = settings$.get().recentRooms.find((r) => r.code === snap.code)
    const name = snap.meta.name || recent?.name || t("room.untitled")

    return (
        <div className="flex h-dvh flex-col">
            <header className="flex items-center gap-1 border-b px-3 py-2">
                <IconButton
                    label={t("room.leave")}
                    onClick={() => {
                        navigate("/")
                        void leaveRoom()
                    }}
                >
                    <LogOutIcon className="-scale-x-100" />
                </IconButton>
                <div className="min-w-0 flex-1 px-1">
                    <h1 className="truncate text-base leading-tight font-semibold">{name}</h1>
                    <button
                        onClick={() => void copyCode()}
                        className="flex items-center gap-1 font-mono text-xs text-muted-foreground hover:text-foreground"
                        title={t("room.copyCode")}
                    >
                        {snap.code}
                        <CopyIcon className="size-3" />
                    </button>
                </div>
                <IconButton label={t("sounds.title")} onClick={() => navigate("/Sounds")}>
                    <MusicIcon />
                </IconButton>
                <IconButton label={t("settings.title")} onClick={() => navigate("/Settings")}>
                    <SettingsIcon />
                </IconButton>
            </header>

            {snap.connectIssue && <ConnectIssueBanner code={snap.code} issue={snap.connectIssue} />}

            <Tabs
                value={tab}
                onValueChange={(v) => {
                    lastTab = String(v)
                    setTab(lastTab)
                }}
                className="min-h-0 flex-1 gap-0"
            >
                <div className="px-3 pt-3">
                    <TabsList className="w-full">
                        <TabsTrigger value="timer">{t("room.tabTimer")}</TabsTrigger>
                        <TabsTrigger value="sounds">{t("room.tabSounds")}</TabsTrigger>
                        <TabsTrigger value="logo">{t("room.tabLogo")}</TabsTrigger>
                        <TabsTrigger value="log">{t("room.tabLog")}</TabsTrigger>
                    </TabsList>
                </div>
                <TabsContent value="timer" className="min-h-0 flex-1 overflow-y-auto">
                    <TimerPanel session={session} snap={snap} onCopyCode={() => void copyCode()} />
                </TabsContent>
                <TabsContent value="sounds" className="min-h-0 flex-1 overflow-y-auto">
                    <PoolPanel session={session} snap={snap} />
                </TabsContent>
                <TabsContent value="logo" className="min-h-0 flex-1 overflow-y-auto">
                    <LogoPanel session={session} snap={snap} />
                </TabsContent>
                <TabsContent value="log" className="min-h-0 flex-1 overflow-y-auto">
                    <LogPanel snap={snap} />
                </TabsContent>
            </Tabs>
        </div>
    )
}

// Dismissing hides the warning until a newer failure (it survives trips to the settings screen).
let dismissed = { code: "", at: 0 }

/** Someone is in the room but the direct connection failed: explain and point to the TURN settings. */
function ConnectIssueBanner({ code, issue }: { code: string; issue: ConnectIssue }) {
    const t = useT()
    const navigate = useNavigate()
    const [, rerender] = useState(0)
    if (dismissed.code === code && dismissed.at >= issue.at) return null

    return (
        <div className="px-3 pt-3">
            <Alert className="border-brand/40 has-data-[slot=alert-action]:pr-10">
                <WifiOffIcon className="text-brand" />
                <AlertTitle className="pr-6">
                    {issue.peers > 1 ? t("connect.titleMany", { n: issue.peers }) : t("connect.title")}
                </AlertTitle>
                <AlertDescription>
                    {issue.turnConfigured ? t("connect.withTurn") : t("connect.noTurn")}
                    <div className="mt-2">
                        <Button
                            size="sm"
                            variant="outline"
                            onClick={() => navigate("/Settings", { state: { focus: "turn" } })}
                        >
                            {t("connect.action")}
                        </Button>
                    </div>
                </AlertDescription>
                <AlertAction>
                    <IconButton
                        label={t("connect.dismiss")}
                        onClick={() => {
                            dismissed = { code, at: issue.at }
                            rerender((n) => n + 1)
                        }}
                    >
                        <XIcon />
                    </IconButton>
                </AlertAction>
            </Alert>
        </div>
    )
}

/** Toasts when someone joins or leaves (by nickname, once their presence arrives). */
function useJoinLeaveToasts(session: RoomSession) {
    const t = useT()
    const known = useRef<Map<string, string> | null>(null)
    useEffect(() => {
        const check = () => {
            const people = new Map(
                session.snapshot$.get().participants.filter((p) => !p.self && p.name !== "…").map((p) => [p.userId, p.name]),
            )
            const prev = known.current
            if (prev) {
                for (const [id, n] of people) if (!prev.has(id)) toast(t("room.joined", { name: n }))
                for (const [id, n] of prev) if (!people.has(id)) toast(t("room.left", { name: n }))
            }
            known.current = people
        }
        check()
        return session.snapshot$.subscribe(check)
    }, [session, t])
}
