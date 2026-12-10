const ROOM_INPUT = /^(?:https?:\/\/[^/?#]+\/r\/|\/r\/)?([a-z0-9]{4})\/?(?:[?#].*)?$/i;

/** Pulls a 4-character room code out of a code or an invite link. */
export function parseRoomCode(text: string): string | null {
  const m = text.trim().match(ROOM_INPUT);
  return m ? m[1].toLowerCase() : null;
}
