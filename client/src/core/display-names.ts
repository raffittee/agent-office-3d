// "Hide project names" (P10-25): the placeholders drawn in place of a room's name and path. Display only: it changes
// no sim behavior, key or id, and the snapshot keeps the real names (the server needs them, and so does the search
// of a room that is hidden on screen: it matches what is drawn, see ui/model.ts).
import { t } from '../../../shared/i18n';

/** What a room needs to be named on screen. */
export interface RoomLike {
  id: string;
  name: string;
  slot: number;
}

/**
 * The name to draw for a room. Hidden: `Room N`, from the room's slot, which the server assigns in arrival order and
 * keeps while the room exists, so the same room is always the same "Room N", across snapshots and across reloads. The
 * original name (or any part of it) never appears in the placeholder.
 */
export function displayRoomName(room: RoomLike, hide: boolean): string {
  return hide ? t('Room {0}', [room.slot + 1]) : room.name;
}

/** The path line under a room's name. Hidden: nothing to show ('' = leave the line out). */
export function displayRoomPath(path: string, hide: boolean): string {
  return hide ? '' : path;
}

/**
 * A server-written text (a notice: "👋 Marina arrived in online-store") with the room's name and path replaced by
 * the placeholder. Only that room's own name is replaced, so a word that happens to match elsewhere in the sentence
 * isn't touched unless it is the room's name.
 */
export function displayRoomText(text: string, room: (RoomLike & { path?: string }) | undefined, hide: boolean): string {
  if (!hide || !room) return text;
  const placeholder = displayRoomName(room, true);
  let out = text;
  // the longer string first: the path contains the name
  for (const secret of [room.path, room.name]) {
    if (secret) out = out.split(secret).join(placeholder);
  }
  return out;
}
