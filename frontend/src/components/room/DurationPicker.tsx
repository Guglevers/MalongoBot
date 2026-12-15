import { useState } from "react"
import { cn } from "cn"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { useT } from "@/lib/i18n"

const presets = [10, 15, 20, 25, 30]

/** Episode length: preset chips plus a free value in minutes. */
export function DurationPicker({ valueMs, onChange, disabled }: {
  valueMs: number
  onChange: (ms: number) => void
  disabled?: boolean
}) {
  const t = useT()
  const minutes = valueMs / 60_000
  const isPreset = presets.includes(minutes)
  const [custom, setCustom] = useState(isPreset ? "" : String(minutes))

  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {presets.map((m) => (
        <Button
          key={m}
          type="button"
          size="sm"
          disabled={disabled}
          variant={m === minutes ? "default" : "outline"}
          onClick={() => {
            setCustom("")
            onChange(m * 60_000)
          }}
        >
          {t("common.minutes", { n: m })}
        </Button>
      ))}
      <Input
        type="number"
        min={1}
        max={600}
        step={1}
        disabled={disabled}
        aria-label={t("timer.custom")}
        placeholder={t("timer.custom")}
        value={isPreset ? custom : custom || String(minutes)}
        onChange={(e) => {
          setCustom(e.target.value)
          const n = Number(e.target.value)
          if (n >= 1 && n <= 600) onChange(Math.round(n * 60) * 1000)
        }}
        className={cn("h-7 w-[4.5rem] text-sm", !isPreset && "border-primary")}
      />
    </div>
  )
}
