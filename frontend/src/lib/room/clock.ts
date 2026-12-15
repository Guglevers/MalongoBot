// Room time: a clock every participant agrees on, so a timer that ends at
// "endsAt" ends at the same moment on every PC even when their system clocks
// disagree by a few seconds.
//
// Each participant measures its offset to every other one (NTP style: ask for
// their Date.now(), assume the answer was taken halfway through the round
// trip). Room time is local time plus the median of the offsets, counting
// ourselves as 0. Everyone computes the median of the same set of clocks, so
// they land on (nearly) the same value, and one PC with a wrong clock does not
// drag the others once there are three or more.

type Sample = { offset: number; rtt: number; at: number }

const keepSamples = 6

export class RoomClock {
  private samples = new Map<string, Sample[]>()
  private offset = 0

  now(): number {
    return Date.now() + this.offset
  }

  /** Current offset of room time from local time, in ms. */
  get offsetMs(): number {
    return this.offset
  }

  /** Measures one peer. Returns true if the room offset changed noticeably. */
  async sample(peerId: string, askTime: () => Promise<number>): Promise<boolean> {
    const t0 = Date.now()
    const remote = await askTime()
    const t1 = Date.now()
    const rtt = t1 - t0
    const list = this.samples.get(peerId) ?? []
    list.push({ offset: remote - (t0 + rtt / 2), rtt, at: t1 })
    this.samples.set(peerId, list.slice(-keepSamples))
    return this.recompute()
  }

  /** Last measured round trip to a peer, in ms. */
  rtt(peerId: string): number | null {
    const best = this.best(peerId)
    return best ? best.rtt : null
  }

  remove(peerId: string): boolean {
    this.samples.delete(peerId)
    return this.recompute()
  }

  /** The sample with the shortest round trip is the most accurate one. */
  private best(peerId: string): Sample | null {
    const list = this.samples.get(peerId)
    if (!list?.length) return null
    return list.reduce((a, b) => (b.rtt < a.rtt ? b : a))
  }

  private recompute(): boolean {
    const offsets = [0]
    for (const id of this.samples.keys()) {
      const b = this.best(id)
      if (b) offsets.push(b.offset)
    }
    offsets.sort((a, b) => a - b)
    const mid = Math.floor(offsets.length / 2)
    const next = offsets.length % 2 ? offsets[mid] : (offsets[mid - 1] + offsets[mid]) / 2
    const changed = Math.abs(next - this.offset) > 50
    this.offset = next
    return changed
  }
}
