// Owner actions the server accepted (P10-16, decision 4): an approval, a denial, an answer or a message that came back
// with an HTTP 2xx. They are the only thing, besides a waiting agent, that sends the Boss to an agent. The UI pushes
// here after the 2xx (never before, never on a refusal); the sim drains the queue each frame into the director.

export interface OwnerAction {
  kind: 'approved' | 'denied' | 'answered' | 'messaged';
  agentId: string;
  /** Epoch ms when the server accepted it. */
  at: number;
}

/** The most actions kept: the oldest fall out. A burst of approvals must not become a backlog of errands. */
export const OWNER_ACTIONS_MAX = 8;

export class OwnerActionQueue {
  private items: OwnerAction[] = [];

  push(a: OwnerAction): void {
    this.items.push(a);
    if (this.items.length > OWNER_ACTIONS_MAX) this.items.splice(0, this.items.length - OWNER_ACTIONS_MAX);
  }

  /** Takes everything queued, oldest first. */
  drain(): OwnerAction[] {
    const out = this.items;
    this.items = [];
    return out;
  }
}
