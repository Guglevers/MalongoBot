import { useState } from "react"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Field, FieldDescription, FieldLabel } from "@/components/ui/field"
import { mediaUrl } from "@/lib/bytes"
import { useT } from "@/lib/i18n"
import { updateSettings } from "@/lib/settings"

export default function WelcomeScreen() {
  const t = useT()
  const [name, setName] = useState("")
  const trimmed = name.trim()

  return (
    <form
      className="flex min-h-dvh flex-col items-center justify-center gap-6 p-8"
      onSubmit={(e) => {
        e.preventDefault()
        if (trimmed) void updateSettings({ nickname: trimmed.slice(0, 32) })
      }}
    >
      <img src={mediaUrl(null)} alt="" className="size-28 drop-shadow-lg" />
      <div className="space-y-2 text-center">
        <h1 className="text-2xl font-semibold">{t("welcome.title")}</h1>
        <p className="text-sm text-muted-foreground">{t("welcome.subtitle")}</p>
      </div>
      <Field className="w-full max-w-xs">
        <FieldLabel htmlFor="nickname">{t("welcome.nickname")}</FieldLabel>
        <Input id="nickname" autoFocus maxLength={32} value={name} onChange={(e) => setName(e.target.value)} />
        <FieldDescription>{t("welcome.nicknameHint")}</FieldDescription>
      </Field>
      <Button type="submit" size="lg" className="w-full max-w-xs" disabled={!trimmed}>
        {t("welcome.continue")}
      </Button>
    </form>
  )
}
