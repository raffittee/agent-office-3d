// Owner actions reach the Boss only after the server said yes (AC10).
import { afterEach, describe, expect, it } from 'vitest';
import type { OwnerAction } from '../core/boss/owner-actions';
import { reportOwnerAction, setOwnerActionSink } from './owner-actions';

const got: OwnerAction[] = [];
afterEach(() => {
  got.length = 0;
  setOwnerActionSink(null);
});

describe('reportOwnerAction', () => {
  it('pushes on a 2xx', () => {
    setOwnerActionSink((a) => got.push(a));
    expect(reportOwnerAction({ ok: true, status: 200 }, 'approved', 'a1', 1234)).toBe(true);
    expect(reportOwnerAction({ ok: true, status: 204 }, 'messaged', 'a2', 5)).toBe(true);
    expect(got).toEqual([
      { kind: 'approved', agentId: 'a1', at: 1234 },
      { kind: 'messaged', agentId: 'a2', at: 5 },
    ]);
  });

  it('pushes nothing on a refusal (a 403 from the edge guard, a 404, a 409, a 500)', () => {
    setOwnerActionSink((a) => got.push(a));
    for (const status of [400, 403, 404, 409, 500]) expect(reportOwnerAction({ ok: false, status }, 'approved', 'a1')).toBe(false);
    expect(got).toEqual([]);
  });

  it('does not throw without a sink', () => {
    expect(reportOwnerAction({ ok: true, status: 200 }, 'denied', 'a1')).toBe(true);
  });
});
