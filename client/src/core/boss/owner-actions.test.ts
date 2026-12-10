import { describe, expect, it } from 'vitest';
import { OWNER_ACTIONS_MAX, OwnerActionQueue, type OwnerAction } from './owner-actions';

const act = (i: number): OwnerAction => ({ kind: 'approved', agentId: `a${i}`, at: i });

describe('OwnerActionQueue', () => {
  it('drains oldest first, and empties', () => {
    const q = new OwnerActionQueue();
    q.push(act(1));
    q.push({ kind: 'messaged', agentId: 'b', at: 2 });
    expect(q.drain().map((a) => a.agentId)).toEqual(['a1', 'b']);
    expect(q.drain()).toEqual([]);
  });

  it('keeps at most 8: the oldest fall out', () => {
    const q = new OwnerActionQueue();
    for (let i = 0; i < 20; i++) q.push(act(i));
    const out = q.drain();
    expect(out).toHaveLength(OWNER_ACTIONS_MAX);
    expect(out[0]!.agentId).toBe('a12');
    expect(out.at(-1)!.agentId).toBe('a19');
  });
});
