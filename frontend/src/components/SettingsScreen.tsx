import { useEffect, useRef, useState } from "react"
import { useLocation, useNavigate } from "react-router-dom"
import { BellRingIcon, CopyIcon, ExternalLinkIcon, LoaderCircleIcon, RefreshCwIcon, Volume2Icon } from "lucide-react"
import { toast } from "sonner"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { Input } from "@/components/ui/input"
import { Slider } from "@/components/ui/slider"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { Select, SelectContent, SelectItem, SelectTrigger, SelectValue } from "@/components/ui/select"
import { Separator } from "@/components/ui/separator"
import { ScreenHeader, SectionTitle } from "@/components/common"
import { DurationPicker } from "@/components/room/DurationPicker"
import { GetObsStatus, GetVersion, ShowAlert } from "../../wailsjs/go/main/App"
import { main } from "../../wailsjs/go/models"
import { BrowserOpenURL, ClipboardSetText } from "../../wailsjs/runtime/runtime"
import { playChime } from "@/lib/audio"
import { currentLang, useT } from "@/lib/i18n"
import { enterRoom, session$ } from "@/lib/room/session"
import { testTurn, turnKey, type TurnTestResult } from "@/lib/turn"
import { repoUrl } from "@/lib/update"
import { updateSettings, useSettings } from "@/lib/settings"
import { useValue } from "@/lib/store"


const first = (v: number | readonly number[]) => (Array.isArray(v) ? v[0] : (v as number))

export default function SettingsScreen() {
  const t = useT()
  const settings = useSettings()
  const inRoom = useValue(session$) !== null
  const [nickname, setNickname] = useState(settings.nickname)
  const [version, setVersion] = useState("")

  useEffect(() => {
    void GetVersion().then(setVersion)
  }, [])

  const save = (patch: Parameters<typeof updateSettings>[0]) =>
    updateSettings(patch).catch((e) => toast.error(t("error.generic", { msg: String(e) })))

  const languages = [
    { value: "auto", label: t("settings.langAuto") },
    { value: "pt", label: "Português" },
    { value: "en", label: "English" },
  ]

  return (
    <div className="flex h-dvh flex-col">
      <ScreenHeader title={t("settings.title")} back={inRoom ? "/Room" : "/"} />
      <div className="flex-1 space-y-5 overflow-y-auto p-4">
        <Field>
          <FieldLabel htmlFor="nick">{t("settings.nickname")}</FieldLabel>
          <Input
            id="nick"
            maxLength={32}
            value={nickname}
            onChange={(e) => setNickname(e.target.value)}
            onBlur={() => (nickname.trim() ? void save({ nickname: nickname.trim() }) : setNickname(settings.nickname))}
          />
        </Field>

        <Field>
          <FieldLabel>{t("settings.language")}</FieldLabel>
          <Select
            items={languages}
            value={settings.language || "auto"}
            onValueChange={(v) => void save({ language: v === "auto" ? "" : String(v) })}
          >
            <SelectTrigger className="w-full">
              <SelectValue />
            </SelectTrigger>
            <SelectContent>
              {languages.map((l) => (
                <SelectItem key={l.value} value={l.value}>
                  {l.label}
                </SelectItem>
              ))}
            </SelectContent>
          </Select>
        </Field>

        <Field>
          <FieldLabel>
            {t("settings.volume")} <span className="ml-auto text-muted-foreground tabular-nums">{Math.round(settings.volume * 100)}%</span>
          </FieldLabel>
          <div className="flex items-center gap-3">
            <Slider
              min={0}
              max={100}
              value={[Math.round(settings.volume * 100)]}
              onValueChange={(v) => void save({ volume: first(v) / 100 })}
              className="flex-1"
            />
            <Button variant="outline" size="sm" onClick={() => playChime()}>
              <Volume2Icon data-icon="inline-start" />
              {t("settings.testSound")}
            </Button>
          </div>
        </Field>

        <Field>
          <FieldLabel>
            {t("settings.alertDuration")}
            <span className="ml-auto text-muted-foreground tabular-nums">{settings.alertDurationMs / 1000}s</span>
          </FieldLabel>
          <div className="flex items-center gap-3">
            <Slider
              min={3}
              max={15}
              value={[settings.alertDurationMs / 1000]}
              onValueChange={(v) => void save({ alertDurationMs: first(v) * 1000 })}
              className="flex-1"
            />
            <Button
              variant="outline"
              size="sm"
              onClick={() =>
                void ShowAlert(main.AlertRequest.createFrom({ logoHash: "", title: t("alert.title"), subtitle: t("alert.test"), tag: "test" }))
              }
            >
              <BellRingIcon data-icon="inline-start" />
              {t("settings.testAlert")}
            </Button>
          </div>
        </Field>

        <Field>
          <FieldLabel>{t("settings.defaultDuration")}</FieldLabel>
          <DurationPicker
            valueMs={settings.defaultDurationMin * 60_000}
            onChange={(ms) => void save({ defaultDurationMin: Math.max(1, Math.round(ms / 60_000)) })}
          />
        </Field>

        <Separator />

        <ObsSection />

        <Separator />

        <TurnSection />

        <Separator />

        <Field orientation="horizontal">
          <Checkbox
            id="update-check"
            checked={!settings.skipUpdateCheck}
            onCheckedChange={(v) => void save({ skipUpdateCheck: !v })}
          />
          <FieldLabel htmlFor="update-check" className="font-normal">{t("settings.updateCheck")}</FieldLabel>
        </Field>

        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>{t("settings.version", { v: version })}</span>
          <Button variant="link" size="sm" className="h-auto p-0 text-xs" onClick={() => BrowserOpenURL(repoUrl)}>
            {t("settings.github")}
            <ExternalLinkIcon data-icon="inline-end" />
          </Button>
        </div>
      </div>
    </div>
  )
}

function ObsSection() {
  const t = useT()
  const settings = useSettings()
  const [status, setStatus] = useState<{ url: string; error: string } | null>(null)
  const [port, setPort] = useState(String(settings.obsPort))

  const refresh = () => GetObsStatus().then(setStatus)
  useEffect(() => {
    void refresh()
  }, [])

  const actualPort = status?.url ? Number(new URL(status.url).port) : 0
  const links = status?.url
    ? [
        { label: t("settings.obsTimer"), url: `${status.url}/obs/timer` },
        { label: t("settings.obsAlert"), url: `${status.url}/obs/alert` },
        { label: t("settings.obsAlertSound"), url: `${status.url}/obs/alert?sound=1` },
      ]
    : []

  return (
    <div className="space-y-3">
      <SectionTitle>{t("settings.obs")}</SectionTitle>
      <FieldDescription>{t("settings.obsHint")}</FieldDescription>
      {status?.error && <p className="text-sm text-destructive">{t("settings.obsError", { msg: status.error })}</p>}
      {actualPort && actualPort !== settings.obsPort && (
        <p className="text-sm text-muted-foreground">{t("settings.obsPortBusy", { port: settings.obsPort, actual: actualPort })}</p>
      )}
      <ul className="space-y-1.5">
        {links.map((l) => (
          <li key={l.url} className="flex items-center gap-2">
            <span className="w-28 shrink-0 text-sm">{l.label}</span>
            <code className="min-w-0 flex-1 truncate rounded bg-muted px-2 py-1 text-xs select-text">{l.url}</code>
            <Button
              size="icon-sm"
              variant="ghost"
              aria-label={t("settings.linkCopied")}
              onClick={() => ClipboardSetText(l.url).then(() => toast.success(t("settings.linkCopied")))}
            >
              <CopyIcon />
            </Button>
          </li>
        ))}
      </ul>
      <Field orientation="horizontal">
        <FieldLabel htmlFor="obs-port" className="w-28">{t("settings.obsPort")}</FieldLabel>
        <Input
          id="obs-port"
          type="number"
          min={1024}
          max={65535}
          className="w-28"
          value={port}
          onChange={(e) => setPort(e.target.value)}
          onBlur={async () => {
            const n = Number(port)
            if (n >= 1024 && n <= 65535 && n !== settings.obsPort) {
              await updateSettings({ obsPort: n })
              await refresh()
            } else setPort(String(settings.obsPort))
          }}
        />
      </Field>
    </div>
  )
}

const turnGuideUrl = () =>
  currentLang() === "en" ? `${repoUrl}/blob/master/README.en.md#restricted-networks-turn` : `${repoUrl}#redes-restritas-turn`

function TurnSection() {
  const t = useT()
  const settings = useSettings()
  const session = useValue(session$)
  const location = useLocation()
  const navigate = useNavigate()
  const ref = useRef<HTMLDivElement>(null)
  const [turn, setTurn] = useState({ turnUrl: settings.turnUrl, turnUser: settings.turnUser, turnPass: settings.turnPass })
  const [result, setResult] = useState<TurnTestResult | "testing" | null>(null)
  const [reconnecting, setReconnecting] = useState(false)

  // Coming from the room's "can't connect" warning: jump straight here.
  useEffect(() => {
    if ((location.state as { focus?: string } | null)?.focus !== "turn") return
    ref.current?.scrollIntoView({ block: "start" })
    ref.current?.querySelector("input")?.focus()
  }, [location.state])

  const clean = { turnUrl: turn.turnUrl.trim(), turnUser: turn.turnUser.trim(), turnPass: turn.turnPass }
  const save = () => {
    if (clean.turnUrl === settings.turnUrl && clean.turnUser === settings.turnUser && clean.turnPass === settings.turnPass) return
    setResult(null)
    updateSettings(clean).catch((e) => toast.error(t("error.generic", { msg: String(e) })))
  }
  const runTest = async () => {
    save()
    setResult("testing")
    setResult(await testTurn(clean))
  }
  const reconnect = async () => {
    if (!session) return
    setReconnecting(true)
    try {
      await enterRoom(session.code)
      navigate("/Room")
    } catch (e) {
      toast.error(t("error.generic", { msg: String(e) }))
    } finally {
      setReconnecting(false)
    }
  }
  // The room keeps the TURN setup it joined with; changes need a rejoin.
  const pending = session !== null && session.turnKey !== turnKey(settings)

  const message =
    result === null || result === "testing"
      ? null
      : result.ok
        ? { ok: true, text: t("settings.turnOk", { ms: result.ms }) }
        : {
            ok: false,
            text: t(
              result.reason === "invalid"
                ? "settings.turnInvalid"
                : result.reason === "incomplete"
                  ? "settings.turnIncomplete"
                  : result.reason === "auth"
                    ? "settings.turnAuth"
                    : "settings.turnUnreachable",
            ),
          }

  return (
    <div ref={ref} className="scroll-mt-4 space-y-3">
      <SectionTitle>{t("settings.turn")}</SectionTitle>
      <FieldDescription>{t("settings.turnHint")}</FieldDescription>
      <Input
        aria-label="TURN URL"
        placeholder={t("settings.turnUrl")}
        spellCheck={false}
        value={turn.turnUrl}
        onChange={(e) => setTurn({ ...turn, turnUrl: e.target.value })}
        onBlur={save}
      />
      <div className="flex gap-2">
        <Input
          aria-label={t("settings.turnUser")}
          placeholder={t("settings.turnUser")}
          spellCheck={false}
          value={turn.turnUser}
          onChange={(e) => setTurn({ ...turn, turnUser: e.target.value })}
          onBlur={save}
        />
        <Input
          type="password"
          aria-label={t("settings.turnPass")}
          placeholder={t("settings.turnPass")}
          value={turn.turnPass}
          onChange={(e) => setTurn({ ...turn, turnPass: e.target.value })}
          onBlur={save}
        />
      </div>
      <div className="flex items-center gap-2">
        <Button variant="outline" size="sm" disabled={result === "testing" || !clean.turnUrl} onClick={() => void runTest()}>
          {result === "testing" && <LoaderCircleIcon data-icon="inline-start" className="animate-spin" />}
          {result === "testing" ? t("settings.turnTesting") : t("settings.turnTest")}
        </Button>
        <Button variant="link" size="sm" className="h-auto px-1 text-xs" onClick={() => BrowserOpenURL(turnGuideUrl())}>
          {t("settings.turnGuide")}
          <ExternalLinkIcon data-icon="inline-end" />
        </Button>
      </div>
      {message && (
        <p role="status" className={message.ok ? "text-sm text-emerald-400" : "text-sm text-destructive"}>
          {message.text}
        </p>
      )}
      {pending && (
        <div className="flex items-center gap-2 rounded-md bg-muted px-3 py-2 text-sm">
          <span className="flex-1 text-muted-foreground">{t("settings.turnPending")}</span>
          <Button size="sm" variant="secondary" disabled={reconnecting} onClick={() => void reconnect()}>
            <RefreshCwIcon data-icon="inline-start" className={reconnecting ? "animate-spin" : undefined} />
            {t("settings.turnReconnect")}
          </Button>
        </div>
      )}
    </div>
  )
}
