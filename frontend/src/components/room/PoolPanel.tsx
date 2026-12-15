import { useNavigate } from "react-router-dom"
import { cn } from "cn"
import { ArrowDownIcon, ArrowUpIcon, ListOrderedIcon, MusicIcon, ShuffleIcon } from "lucide-react"
import { toast } from "sonner"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Checkbox } from "@/components/ui/checkbox"
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group"
import { IconButton, PlayButton, SectionTitle } from "@/components/common"
import { EndSound } from "@/components/room/TimerPanel"
import { formatSeconds, useT } from "@/lib/i18n"
import { setAllInPool, updateItem, useLibrary } from "@/lib/library"
import { orderedPool, type PoolEntry, type PoolMode } from "@/lib/room/model"
import type { RoomSession, RoomSnapshot } from "@/lib/room/session"

export function PoolPanel({ session, snap }: { session: RoomSession; snap: RoomSnapshot }) {
  const t = useT()
  const navigate = useNavigate()
  const { sounds } = useLibrary()
  const run = (p: Promise<unknown>) => p.catch((e) => toast.error(t("error.generic", { msg: String(e) })))

  const mode = snap.pool.mode
  const byHash = new Map(snap.available.map((e) => [e.hash, e]))
  const list: PoolEntry[] =
    mode === "order"
      ? orderedPool(snap.pool.order, snap.available.map((e) => e.hash)).map((h) => byHash.get(h)!)
      : snap.available
  const upcoming = snap.timer.status !== "idle" ? snap.timer.sound : null

  const allInPool = sounds.length > 0 && sounds.every((s) => s.inPool)
  const someInPool = sounds.some((s) => s.inPool)

  return (
    <div className="space-y-4 p-3">
      <div className="space-y-2">
        <ToggleGroup
          variant="outline"
          className="w-full"
          value={[mode]}
          onValueChange={(v: unknown[]) => {
            const next = v[0] as PoolMode | undefined
            if (next && next !== mode) void run(session.setPoolMode(next))
          }}
        >
          <ToggleGroupItem value="shuffle" className="flex-1">
            <ShuffleIcon /> {t("pool.shuffle")}
          </ToggleGroupItem>
          <ToggleGroupItem value="order" className="flex-1">
            <ListOrderedIcon /> {t("pool.order")}
          </ToggleGroupItem>
        </ToggleGroup>
        <p className="text-xs text-muted-foreground">{mode === "order" ? t("pool.orderHint") : t("pool.shuffleHint")}</p>
      </div>

      <EndSound session={session} snap={snap} run={run} />

      <section className="space-y-2">
        <SectionTitle>{t("pool.roomPool", { n: list.length })}</SectionTitle>
        {list.length === 0 ? (
          <p className="rounded-xl border border-dashed p-4 text-center text-sm text-muted-foreground">{t("pool.empty")}</p>
        ) : (
          <ul className="divide-y rounded-xl border">
            {list.map((e, i) => (
              <li key={e.hash} className={cn("flex items-center gap-1 py-1 pr-1 pl-2 text-sm", e.hash === upcoming && "bg-brand/10")}>
                {mode === "order" && <span className="w-5 text-xs text-muted-foreground tabular-nums">{i + 1}</span>}
                <PlayButton hash={e.hash} before={() => session.fetchSound(e)} />
                <div className="min-w-0 flex-1">
                  <div className="truncate">{e.name}</div>
                  <div className="truncate text-xs text-muted-foreground">
                    {t("timer.from", { name: e.ownerId === snap.selfId ? t("common.you") : e.ownerName })}
                    {e.durationMs > 0 && ` · ${formatSeconds(e.durationMs)}`}
                  </div>
                </div>
                {e.hash === upcoming && <Badge className="bg-brand text-brand-foreground">{t("pool.next")}</Badge>}
                {mode === "order" && (
                  <>
                    <IconButton label={t("pool.moveUp")} disabled={i === 0} onClick={() => run(session.moveSound(e.hash, -1))}>
                      <ArrowUpIcon />
                    </IconButton>
                    <IconButton label={t("pool.moveDown")} disabled={i === list.length - 1} onClick={() => run(session.moveSound(e.hash, 1))}>
                      <ArrowDownIcon />
                    </IconButton>
                  </>
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="space-y-2">
        <SectionTitle
          right={
            sounds.length > 0 && (
              <label className="flex items-center gap-2 text-xs text-muted-foreground">
                {t("pool.selectAll")}
                <Checkbox checked={allInPool} indeterminate={!allInPool && someInPool} onCheckedChange={(v) => void setAllInPool(Boolean(v))} />
              </label>
            )
          }
        >
          {t("pool.mine")}
        </SectionTitle>
        {sounds.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("pool.noSounds")}</p>
        ) : (
          <ul className="space-y-0.5">
            {sounds.map((s) => (
              <li key={s.hash}>
                <label className="flex items-center gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-muted/40">
                  <Checkbox checked={s.inPool} onCheckedChange={(v) => void updateItem(s, { inPool: Boolean(v) })} />
                  <span className="min-w-0 flex-1 truncate">{s.name}</span>
                  <span className="text-xs text-muted-foreground tabular-nums">{formatSeconds(s.durationMs)}</span>
                </label>
              </li>
            ))}
          </ul>
        )}
        <Button variant="outline" className="w-full" onClick={() => navigate("/Sounds")}>
          <MusicIcon data-icon="inline-start" />
          {t("pool.manage")}
        </Button>
      </section>
    </div>
  )
}
