// P10-25 (v2 spec R9, Review Focus 1): every field of the broadcast types has exactly one class. The `satisfies`
// tables prove at compile time that none is missing; these tests prove at runtime that a populated snapshot (the demo
// office's, and one with every optional field set) has no key without a class, and that the walk finds one.
import { describe, expect, it } from 'vitest';
import {
  ACCOUNT_INFO_CLASSES,
  ACCOUNT_USAGE_CLASSES,
  ACTIVITY_CLASSES,
  AGENT_INFO_CLASSES,
  AGENT_STATS_CLASSES,
  ASK_OPTION_CLASSES,
  ASK_QUESTION_CLASSES,
  FEED_ITEM_CLASSES,
  FIELD_CLASSES,
  NOTICE_CLASSES,
  OFFICE_SNAPSHOT_CLASSES,
  PERMISSION_REQUEST_CLASSES,
  PERMISSION_SUGGESTION_CLASSES,
  PROVIDER_CAPABILITIES_CLASSES,
  PROVIDER_META_CLASSES,
  ROOM_EFFECT_CLASSES,
  ROOM_INFO_CLASSES,
  SHELL_JOB_CLASSES,
  SNAPSHOT_META_CLASSES,
  SOURCE_INFO_CLASSES,
  TASK_ITEM_CLASSES,
  USAGE_WINDOW_CLASSES,
  fieldClass,
  unclassifiedKeys,
} from './classification';
import { createMockOffice } from './demo/mock';
import type { AgentInfo, FeedItem, Notice, OfficeSnapshot } from './protocol';

const T0 = Date.parse('2026-10-25T09:00:00Z');

/** The demo office's snapshot after `minutes` of simulated time, and every snapshot, feed item and notice on the way. */
function demoRun(minutes: number): { last: OfficeSnapshot; snapshots: OfficeSnapshot[]; feed: FeedItem[]; notices: Notice[] } {
  const mock = createMockOffice({ seed: 7, sessions: 12 }, T0);
  const snapshots: OfficeSnapshot[] = [mock.office.commit().snapshot];
  const feed: FeedItem[] = [];
  const notices: Notice[] = [];
  for (let now = T0 + 5_000; now <= T0 + minutes * 60_000; now += 5_000) {
    const r = mock.step(now);
    if (r.changed) snapshots.push(r.snapshot);
    feed.push(...r.feed);
    notices.push(...r.notices);
  }
  return { last: snapshots[snapshots.length - 1]!, snapshots, feed, notices };
}

/** A snapshot with every optional field of every interface set: usage, tasks, jobs, questions, permission, effect. */
function fullSnapshot(base: OfficeSnapshot): OfficeSnapshot {
  const agent: AgentInfo = {
    ...base.agents[0]!,
    parentId: 'claude-code:demo:parent',
    title: 'Fix the checkout',
    waitingFor: 'approve a permission',
    activity: {
      id: 'claude-code:demo:s1#tool:1',
      kind: 'run',
      icon: '▶',
      text: 'Running npm test',
      detail: 'npm test',
      tool: 'Bash',
      at: T0,
      durationMs: 1200,
      error: false,
      questions: [{ index: 0, question: 'Which one?', header: 'Pick', multiSelect: false, options: [{ index: 0, label: 'A', description: 'the first' }] }],
    },
    recent: [{ id: 'claude-code:demo:s1#tool:0', kind: 'read', icon: '📖', text: 'Reading a.ts', at: T0 }],
    tasks: [{ id: '1', title: 'Write tests', status: 'in_progress', activeForm: 'Writing tests' }],
    jobs: [{ id: 'job-1', label: 'dev server', command: 'npm run dev', startedAt: T0, background: true, kind: 'shell' }],
    model: 'claude-opus',
    gitBranch: 'main',
    stats: { toolCalls: 3, tokensIn: 10, tokensOut: 5, costUSD: 0.1, linesAdded: 4, linesRemoved: 2, subagents: 1 },
    background: true,
    permission: {
      id: 'p1',
      provider: 'claude-code',
      tool: 'Bash',
      title: 'Bash(npm test)',
      text: 'Running the tests',
      icon: '🧪',
      input: 'npm test',
      subagent: 'Explore',
      suggestions: [{ index: 0, rules: ['Bash(npm test:*)'], destination: 'session' }],
      questions: [{ index: 0, question: 'Which one?', options: [{ index: 0, label: 'A' }] }],
      queued: 1,
      createdAt: T0,
      expiresAt: T0 + 1000,
    },
    canMessage: true,
  };
  return {
    ...base,
    rooms: [{ ...base.rooms[0]!, effect: { kind: 'party', text: 'CI passed', at: T0, until: T0 + 1000, agentId: agent.id } }, ...base.rooms.slice(1)],
    agents: [agent, ...base.agents.slice(1)],
    accounts: [
      {
        id: 'demo',
        provider: 'claude-code',
        short: 'C',
        name: 'Claude Code',
        email: 'owner@example.com',
        organization: 'Example',
        plan: 'Max',
        color: '#d97757',
        sessions: 2,
        usage: { source: 'statusline', noQuota: false, fetchedAt: T0, fiveHour: { utilization: 40, resetsAt: T0 }, sevenDay: { utilization: 10, resetsAt: T0 } },
        usageStatus: 'ok',
      },
    ],
    meta: {
      ...base.meta,
      sources: [{ provider: 'claude-code', label: 'Claude Code', path: '/home/dev/.claude', sessions: 1, ok: false, error: 'EACCES' }],
      build: 'main-abc',
      theme: 'modern',
      interactive: true,
    },
  };
}

const FULL_FEED: FeedItem = { id: 'a#tool:1', agentId: 'a', roomId: '/r', agentName: 'Marina', roomName: 'r', provider: 'claude-code', account: 'demo', activity: { id: 'a#tool:1', kind: 'read', icon: '📖', text: 'x', at: T0 } };
const FULL_NOTICE: Notice = { id: 'n-1', level: 'info', text: 'hello', agentId: 'a', roomId: '/r', at: T0 };

describe('the tables', () => {
  const ALL = {
    OFFICE_SNAPSHOT_CLASSES,
    SNAPSHOT_META_CLASSES,
    ROOM_INFO_CLASSES,
    ROOM_EFFECT_CLASSES,
    AGENT_INFO_CLASSES,
    ACTIVITY_CLASSES,
    ASK_QUESTION_CLASSES,
    ASK_OPTION_CLASSES,
    TASK_ITEM_CLASSES,
    SHELL_JOB_CLASSES,
    AGENT_STATS_CLASSES,
    PERMISSION_REQUEST_CLASSES,
    PERMISSION_SUGGESTION_CLASSES,
    SOURCE_INFO_CLASSES,
    ACCOUNT_INFO_CLASSES,
    ACCOUNT_USAGE_CLASSES,
    USAGE_WINDOW_CLASSES,
    PROVIDER_META_CLASSES,
    PROVIDER_CAPABILITIES_CLASSES,
    FEED_ITEM_CLASSES,
    NOTICE_CLASSES,
  };

  it('give every field exactly one of the five classes', () => {
    for (const [name, table] of Object.entries(ALL)) {
      for (const [key, cls] of Object.entries(table)) expect(FIELD_CLASSES, `${name}.${key}`).toContain(cls);
    }
  });

  it('follow the overview: what the office draws is structure, words from the work are sensitive, paths are identity', () => {
    expect(fieldClass('AgentInfo', 'status')).toBe('structure');
    expect(fieldClass('AgentInfo', 'role')).toBe('opt-in');
    expect(fieldClass('AgentInfo', 'title')).toBe('sensitive-content');
    expect(fieldClass('AgentInfo', 'gitBranch')).toBe('sensitive-content');
    expect(fieldClass('AgentInfo', 'permission')).toBe('control');
    expect(fieldClass('AgentInfo', 'canMessage')).toBe('control');
    expect(fieldClass('Activity', 'kind')).toBe('structure');
    expect(fieldClass('Activity', 'text')).toBe('sensitive-content');
    expect(fieldClass('RoomInfo', 'slot')).toBe('structure');
    expect(fieldClass('RoomInfo', 'path')).toBe('paths-identity');
    expect(fieldClass('AccountInfo', 'email')).toBe('paths-identity');
    expect(fieldClass('AgentInfo', 'nope')).toBeUndefined();
  });
});

describe('unclassifiedKeys', () => {
  const run = demoRun(120);

  it('the demo office has agents, rooms, accounts, a feed and notices to walk (a sample that means something)', () => {
    expect(run.last.agents.length).toBeGreaterThan(3);
    expect(run.last.rooms.length).toBeGreaterThan(2);
    expect(run.last.accounts.length).toBeGreaterThan(0);
    expect(run.feed.length).toBeGreaterThan(20);
    expect(run.notices.length).toBeGreaterThan(5);
  });

  it('every key of every demo snapshot, feed item and notice has a class', () => {
    for (const s of run.snapshots) expect(unclassifiedKeys(s, 'snapshot')).toEqual([]);
    for (const f of run.feed) expect(unclassifiedKeys(f, 'feed-item')).toEqual([]);
    for (const n of run.notices) expect(unclassifiedKeys(n, 'notice')).toEqual([]);
  });

  it('a snapshot with every optional field set fully classifies (Review Focus 1)', () => {
    const full = fullSnapshot(run.last);
    expect(unclassifiedKeys(full, 'snapshot')).toEqual([]);
    expect(unclassifiedKeys(FULL_FEED, 'feed-item')).toEqual([]);
    expect(unclassifiedKeys(FULL_NOTICE, 'notice')).toEqual([]);
  });

  it('the full sample really has every field of each interface (no table lists a field nothing ever carries)', () => {
    const full = fullSnapshot(run.last);
    const agent = full.agents[0]!;
    const keys = (o: object) => Object.keys(o).sort();
    expect(keys(full)).toEqual(keys(OFFICE_SNAPSHOT_CLASSES).sort());
    expect(keys(full.meta)).toEqual(keys(SNAPSHOT_META_CLASSES));
    expect(keys(full.rooms[0]!)).toEqual(keys(ROOM_INFO_CLASSES));
    expect(keys(full.rooms[0]!.effect!)).toEqual(keys(ROOM_EFFECT_CLASSES));
    expect(keys(agent)).toEqual(keys(AGENT_INFO_CLASSES));
    expect(keys(agent.activity!)).toEqual(keys(ACTIVITY_CLASSES));
    expect(keys(agent.activity!.questions![0]!)).toEqual(keys(ASK_QUESTION_CLASSES));
    expect(keys(agent.activity!.questions![0]!.options[0]!)).toEqual(keys(ASK_OPTION_CLASSES));
    expect(keys(agent.tasks[0]!)).toEqual(keys(TASK_ITEM_CLASSES));
    expect(keys(agent.jobs![0]!)).toEqual(keys(SHELL_JOB_CLASSES));
    expect(keys(agent.stats)).toEqual(keys(AGENT_STATS_CLASSES));
    expect(keys(agent.permission!)).toEqual(keys(PERMISSION_REQUEST_CLASSES));
    expect(keys(agent.permission!.suggestions![0]!)).toEqual(keys(PERMISSION_SUGGESTION_CLASSES));
    expect(keys(full.meta.sources[0]!)).toEqual(keys(SOURCE_INFO_CLASSES));
    expect(keys(full.accounts[0]!)).toEqual(keys(ACCOUNT_INFO_CLASSES));
    expect(keys(full.accounts[0]!.usage!)).toEqual(keys(ACCOUNT_USAGE_CLASSES));
    expect(keys(full.accounts[0]!.usage!.fiveHour!)).toEqual(keys(USAGE_WINDOW_CLASSES));
    expect(keys(full.meta.providers[0]!)).toEqual(keys(PROVIDER_META_CLASSES));
    expect(keys(full.meta.providers[0]!.capabilities)).toEqual(keys(PROVIDER_CAPABILITIES_CLASSES));
    expect(keys(FULL_FEED)).toEqual(keys(FEED_ITEM_CLASSES));
    expect(keys(FULL_NOTICE)).toEqual(keys(NOTICE_CLASSES));
  });

  it('reports a key nothing classifies, with its dotted path', () => {
    const agent = { ...run.last.agents[0]!, newField: 1 };
    expect(unclassifiedKeys({ ...run.last, agents: [agent] }, 'snapshot')).toEqual(['agents[].newField']);
  });

  it('finds an unknown key at any depth: nested objects, arrays inside arrays, the other roots', () => {
    const full = fullSnapshot(run.last);
    const agent = full.agents[0]!;
    const deep = {
      ...full,
      topLevel: true,
      agents: [
        {
          ...agent,
          stats: { ...agent.stats, extra: 1 },
          activity: { ...agent.activity!, questions: [{ ...agent.activity!.questions![0]!, options: [{ ...agent.activity!.questions![0]!.options[0]!, rank: 2 }] }] },
        },
      ],
      accounts: [{ ...full.accounts[0]!, usage: { ...full.accounts[0]!.usage!, fiveHour: { utilization: 1, burn: 2 } } }],
      meta: { ...full.meta, providers: [{ ...full.meta.providers[0]!, capabilities: { ...full.meta.providers[0]!.capabilities, voice: true } }] },
    };
    expect(unclassifiedKeys(deep, 'snapshot').sort()).toEqual([
      'accounts[].usage.fiveHour.burn',
      'agents[].activity.questions[].options[].rank',
      'agents[].stats.extra',
      'meta.providers[].capabilities.voice',
      'topLevel',
    ]);
    expect(unclassifiedKeys({ ...FULL_FEED, activity: { ...FULL_FEED.activity, extra: 1 } }, 'feed-item')).toEqual(['activity.extra']);
    expect(unclassifiedKeys({ ...FULL_NOTICE, extra: 1 }, 'notice')).toEqual(['extra']);
  });

  it('ignores undefined values (JSON drops them) and does not trust inherited names', () => {
    expect(unclassifiedKeys({ ...run.last, build: undefined, ghost: undefined }, 'snapshot')).toEqual([]);
    expect(unclassifiedKeys(JSON.parse('{"rev":1,"constructor":1,"__proto__x":2}'), 'snapshot').sort()).toEqual(['__proto__x', 'constructor']);
  });

  it('a value that is not an object has nothing to report', () => {
    expect(unclassifiedKeys(null, 'snapshot')).toEqual([]);
    expect(unclassifiedKeys('x', 'notice')).toEqual([]);
  });
});
