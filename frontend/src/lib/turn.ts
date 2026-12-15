// TURN servers relay the connection when two PCs can't reach each other
// directly (strict NATs, company or campus networks, some 4G carriers).

export type TurnFields = { turnUrl: string; turnUser: string; turnPass: string }

/** The URLs in the settings field: several are allowed, separated by spaces, commas or new lines. */
export function turnUrls(field: string): string[] {
  return field.split(/[\s,;]+/).filter(Boolean)
}

/** turn:host[:port][?transport=udp|tcp] or turns:… (what RTCPeerConnection accepts). */
export function validTurnUrl(url: string): boolean {
  return /^turns?:[^\s:/?#]+(:\d{1,5})?(\?transport=(udp|tcp))?$/i.test(url)
}

/**
 * Trystero's turnConfig for the current settings, or undefined when no usable
 * TURN is set. WebRTC requires a username and password for turn: URLs (the
 * connection would throw without them), so an incomplete setup is left out.
 */
export function turnConfig(s: TurnFields): RTCIceServer[] | undefined {
  const urls = turnUrls(s.turnUrl).filter(validTurnUrl)
  if (!urls.length || !s.turnUser || !s.turnPass) return undefined
  return [{ urls, username: s.turnUser, credential: s.turnPass }]
}

/** Identifies a TURN configuration, to tell whether the settings changed after joining a room. */
export function turnKey(s: TurnFields): string {
  return JSON.stringify(turnConfig(s) ?? null)
}

export type TurnTestResult =
  | { ok: true; ms: number }
  | { ok: false; reason: "invalid" | "incomplete" | "auth" | "unreachable" }

/**
 * Asks the TURN server for a relay address, the same thing a real connection
 * does: it only hands one out when the address, port and credentials are all
 * right. A relay candidate means the server works; a 4xx error means the
 * username or password was refused.
 */
export async function testTurn(s: TurnFields, timeoutMs = 8000): Promise<TurnTestResult> {
  const urls = turnUrls(s.turnUrl)
  if (!urls.length || !urls.every(validTurnUrl)) return { ok: false, reason: "invalid" }
  if (!s.turnUser || !s.turnPass) return { ok: false, reason: "incomplete" }

  const started = performance.now()
  let pc: RTCPeerConnection
  try {
    pc = new RTCPeerConnection({
      iceServers: [{ urls, username: s.turnUser, credential: s.turnPass }],
      iceTransportPolicy: "relay",
    })
  } catch {
    return { ok: false, reason: "invalid" }
  }
  try {
    return await new Promise<TurnTestResult>((resolve) => {
      let authFailed = false
      const timer = setTimeout(() => resolve({ ok: false, reason: authFailed ? "auth" : "unreachable" }), timeoutMs)
      const done = (r: TurnTestResult) => {
        clearTimeout(timer)
        resolve(r)
      }
      pc.onicecandidate = (e) => {
        if (e.candidate?.type === "relay" || / typ relay /.test(e.candidate?.candidate ?? "")) {
          done({ ok: true, ms: Math.round(performance.now() - started) })
        } else if (!e.candidate) {
          // Gathering finished without a relay address.
          done({ ok: false, reason: authFailed ? "auth" : "unreachable" })
        }
      }
      // 4xx: the server answered and refused the allocation, almost always over the
      // credentials (coturn answers 401, others 400 or 403). 7xx: Chromium couldn't reach it.
      pc.onicecandidateerror = (e) => {
        const code = (e as RTCPeerConnectionIceErrorEvent).errorCode
        if (code >= 400 && code < 500) authFailed = true
      }
      pc.createDataChannel("turn-test")
      void pc
        .createOffer()
        .then((offer) => pc.setLocalDescription(offer))
        .catch(() => done({ ok: false, reason: "invalid" }))
    })
  } finally {
    pc.close()
  }
}
