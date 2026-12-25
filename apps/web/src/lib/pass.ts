export interface Pass { room: string; ticket: string; url: string }
let kept: Pass | null = null

/** Opening a room gives the ticket for it at once. It is kept here until the page of the room has loaded. */
export const keepTicket = (pass: Pass) => { kept = pass }
export function takeTicket(room: string): Pass | null {
  const pass = kept?.room === room ? kept : null
  kept = null
  return pass
}
