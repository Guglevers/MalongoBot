import { toast } from "sonner"
import { GetVersion } from "../../wailsjs/go/main/App"
import { BrowserOpenURL } from "../../wailsjs/runtime/runtime"
import { t } from "./i18n"
import { settings$ } from "./settings"

export const repoUrl = "https://github.com/Guglevers/MalongoBot"
const latestApi = "https://api.github.com/repos/Guglevers/MalongoBot/releases/latest"

let checked = false

/**
 * Whether version a is newer than b: "1.2.10" > "1.2.9", and a release is
 * newer than its own pre-releases ("0.1.0" > "0.1.0-beta.2" > "0.1.0-beta.1").
 */
export function newer(a: string, b: string): boolean {
  const parse = (v: string) => {
    const [core, pre = ""] = v.trim().replace(/^v/, "").split(/-(.*)/s)
    return { nums: core.split(".").map((n) => Number(n) || 0), pre }
  }
  const [x, y] = [parse(a), parse(b)]
  for (let i = 0; i < Math.max(x.nums.length, y.nums.length); i++) {
    if ((x.nums[i] ?? 0) !== (y.nums[i] ?? 0)) return (x.nums[i] ?? 0) > (y.nums[i] ?? 0)
  }
  if (!x.pre || !y.pre) return !x.pre && !!y.pre
  return x.pre.localeCompare(y.pre, "en", { numeric: true }) > 0
}

/**
 * Once per launch, unless turned off in the settings: if GitHub has a newer
 * release, show a toast with a download link. GitHub's "latest" release never
 * is a pre-release, so betas are announced only to people who look for them.
 */
export async function checkForUpdate() {
  if (checked || settings$.get().skipUpdateCheck) return
  checked = true
  try {
    const current = await GetVersion()
    if (current.includes("dev")) return // local builds
    const res = await fetch(latestApi, { headers: { Accept: "application/vnd.github+json" } })
    if (!res.ok) return
    const release = (await res.json()) as { tag_name?: string; html_url?: string }
    if (!release.tag_name || !newer(release.tag_name, current)) return
    toast(t("update.available", { v: release.tag_name.replace(/^v/, "") }), {
      duration: 15_000,
      action: { label: t("update.download"), onClick: () => BrowserOpenURL(release.html_url ?? `${repoUrl}/releases/latest`) },
    })
  } catch {
    // offline or rate-limited: try again next launch
  }
}
