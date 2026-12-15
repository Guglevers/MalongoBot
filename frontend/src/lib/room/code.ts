// Invite codes: 12 characters from an alphabet without look-alikes (no 0/O, 1/I/L),
// shown as K7QF-9XMB-2HTD. ~59 bits, so a room cannot be found by guessing.

const alphabet = "23456789ABCDEFGHJKMNPQRSTUVWXYZ"

export function newRoomCode(): string {
  const bytes = crypto.getRandomValues(new Uint8Array(12))
  const chars = Array.from(bytes, (b) => alphabet[b % alphabet.length]).join("")
  return `${chars.slice(0, 4)}-${chars.slice(4, 8)}-${chars.slice(8, 12)}`
}

/** Normalizes user input (lowercase, spaces, missing dashes) or returns null if invalid. */
export function parseRoomCode(input: string): string | null {
  const raw = input.toUpperCase().replace(/[^0-9A-Z]/g, "")
  if (raw.length !== 12) return null
  for (const c of raw) if (!alphabet.includes(c)) return null
  return `${raw.slice(0, 4)}-${raw.slice(4, 8)}-${raw.slice(8, 12)}`
}
