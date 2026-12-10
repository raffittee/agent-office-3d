// Telling the Boss what the owner just did (P10-16, AC10). An approval, a denial, an answer or a message sends the Boss
// to that agent, but only once the server accepted it: `reportOwnerAction` pushes after an HTTP 2xx and never on a
// refusal or a network error. The sink is the sim's queue (ui/index.ts connects it), so this file stays free of the sim.
import type { OwnerAction } from '../core/boss/owner-actions';

type Sink = (a: OwnerAction) => void;
let sink: Sink | null = null;

/** Connects the queue the actions go to (null disconnects it). */
export function setOwnerActionSink(next: Sink | null): void {
  sink = next;
}

/**
 * Pushes `kind` for `agentId` when `res` is a 2xx; false, and nothing pushed, otherwise. `now` is for tests.
 */
export function reportOwnerAction(res: { ok: boolean; status: number }, kind: OwnerAction['kind'], agentId: string, now: number = Date.now()): boolean {
  if (!res.ok || res.status < 200 || res.status > 299) return false;
  sink?.({ kind, agentId, at: now });
  return true;
}
