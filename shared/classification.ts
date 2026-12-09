// Field classification of the broadcast types (P10-25, v2 spec R9, ADR 0012).
//
// Today the snapshot is an owner-only firehose: every field goes to every browser, because every browser is the
// owner's. A visitor feature (someone else looking at the office) would need to know, per field, what may leave the
// owner's machine. This file records that decision for every field, and a test fails when a field is added without
// one. It changes no behavior: nothing here filters anything. It only names the classes.
//
// Classes (the overview's "Data" table):
// - structure          what the office draws and animates: status, kind, provider, seed, slot, activity kind/icon.
//                      Safe to show anyone.
// - opt-in             harmless in small doses but the owner's call: role, model, stats, task titles.
// - sensitive-content  words from the work itself: titles, activity text/detail, jobs, feed, notices, branch names.
// - paths-identity     where the owner's files are and who the owner is: room path/id/name, session and account ids,
//                      email, plan and usage. A visitor view would also have to remap every id that embeds them.
// - control            the session-touching features: permission requests, messaging, conversations.
//
// Container keys (a key whose value is an object or array with its own table) take the class of what the whole value
// carries, with the children classified one by one in their own table. A projection must descend into the children:
// `activity` is `sensitive-content` as a whole, but its `kind` and `icon` are `structure`.
//
// Every table uses `satisfies Record<keyof X, FieldClass>`, so a new field fails the typecheck until it is classified,
// and `unclassifiedKeys` walks a populated sample at runtime to catch a key that a type doesn't declare (a typo, a
// `as` cast, a widened server payload).
import type {
  AccountInfo,
  AccountUsage,
  Activity,
  AgentInfo,
  AgentStats,
  AskQuestion,
  FeedItem,
  Notice,
  OfficeSnapshot,
  PermissionRequestInfo,
  PermissionSuggestionInfo,
  ProviderCapabilities,
  ProviderMeta,
  RoomEffect,
  RoomInfo,
  ShellJob,
  SourceInfo,
  TaskItem,
  UsageWindow,
} from './protocol';

export const FIELD_CLASSES = ['structure', 'opt-in', 'sensitive-content', 'paths-identity', 'control'] as const;
export type FieldClass = (typeof FIELD_CLASSES)[number];

/** The `meta` object of the snapshot (an inline type in protocol.ts). */
export type SnapshotMeta = OfficeSnapshot['meta'];
/** One option of an ask-the-user question (an inline type in protocol.ts). */
export type AskOption = AskQuestion['options'][number];

// ---------------------------------------------------------------------------------------------------- the tables

export const OFFICE_SNAPSHOT_CLASSES = {
  rev: 'structure',
  serverTime: 'structure',
  rooms: 'paths-identity', // container: id, name and path are paths-identity; slot and seed are structure
  agents: 'sensitive-content', // container: mixed, see AGENT_INFO_CLASSES
  accounts: 'paths-identity', // container
  meta: 'structure', // container: see SNAPSHOT_META_CLASSES
} satisfies Record<keyof OfficeSnapshot, FieldClass>;

export const SNAPSHOT_META_CLASSES = {
  demo: 'structure',
  sources: 'paths-identity', // container: config dirs and endpoints of the owner's machine
  providers: 'structure', // container
  startedAt: 'structure',
  version: 'structure',
  build: 'structure',
  theme: 'structure',
  // Judgment call: it says that approving and messaging are on, which a visitor must not learn or be offered.
  interactive: 'control',
} satisfies Record<keyof SnapshotMeta, FieldClass>;

export const ROOM_INFO_CLASSES = {
  id: 'paths-identity', // the normalized project path
  name: 'paths-identity', // the folder name, or an alias
  path: 'paths-identity',
  slot: 'structure',
  seed: 'structure', // a hash of the id: not reversible in practice, and it only drives colors and decoration
  createdAt: 'structure',
  // Judgment call: the banner text comes from a CI or PR event in a transcript, so it can name a repo or a branch.
  effect: 'sensitive-content', // container: see ROOM_EFFECT_CLASSES
} satisfies Record<keyof RoomInfo, FieldClass>;

export const ROOM_EFFECT_CLASSES = {
  kind: 'structure',
  text: 'sensitive-content',
  at: 'structure',
  until: 'structure',
  agentId: 'paths-identity',
} satisfies Record<keyof RoomEffect, FieldClass>;

export const AGENT_INFO_CLASSES = {
  // Judgment call: the id is `provider:account:session[:agent]`, so it embeds the account slug and the session id.
  id: 'paths-identity',
  kind: 'structure',
  provider: 'structure',
  parentId: 'paths-identity', // an agent id
  roomId: 'paths-identity', // the project path
  name: 'structure', // a generated first name, not the owner's
  look: 'structure',
  role: 'opt-in', // "Main agent", or a subagent type such as "Explore"
  title: 'sensitive-content', // the session title or the subagent's task
  sessionId: 'paths-identity',
  account: 'paths-identity',
  status: 'structure',
  waitingFor: 'sensitive-content', // can carry the question's or the permission's wording
  activity: 'sensitive-content', // container: see ACTIVITY_CLASSES
  recent: 'sensitive-content', // container of activities
  tasks: 'opt-in', // container: see TASK_ITEM_CLASSES
  jobs: 'sensitive-content', // container: see SHELL_JOB_CLASSES
  model: 'opt-in',
  gitBranch: 'sensitive-content',
  startedAt: 'structure',
  lastEventAt: 'structure',
  statusSince: 'structure',
  stats: 'opt-in', // container: see AGENT_STATS_CLASSES
  seed: 'structure',
  background: 'structure',
  permission: 'control', // container: see PERMISSION_REQUEST_CLASSES
  canMessage: 'control',
} satisfies Record<keyof AgentInfo, FieldClass>;

export const ACTIVITY_CLASSES = {
  // Judgment call: ids are `<agent id>#tool:<call id>` and so on, so they embed the agent id.
  id: 'paths-identity',
  kind: 'structure',
  icon: 'structure',
  text: 'sensitive-content',
  detail: 'sensitive-content', // full command, path, query
  // Judgment call: a raw tool name is mostly generic ("Bash") but MCP tools name the owner's integrations
  // ("mcp__github__create_issue"), so it is the owner's call rather than structure.
  tool: 'opt-in',
  at: 'structure',
  durationMs: 'structure',
  error: 'structure',
  questions: 'sensitive-content', // container: see ASK_QUESTION_CLASSES
} satisfies Record<keyof Activity, FieldClass>;

export const ASK_QUESTION_CLASSES = {
  index: 'structure',
  question: 'sensitive-content',
  header: 'sensitive-content',
  multiSelect: 'structure',
  options: 'sensitive-content', // container: see ASK_OPTION_CLASSES
} satisfies Record<keyof AskQuestion, FieldClass>;

export const ASK_OPTION_CLASSES = {
  index: 'structure',
  label: 'sensitive-content',
  description: 'sensitive-content',
} satisfies Record<keyof AskOption, FieldClass>;

export const TASK_ITEM_CLASSES = {
  id: 'structure',
  title: 'opt-in', // the overview lists task titles as opt-in
  status: 'structure',
  activeForm: 'opt-in', // the same wording as the title, in the present tense
} satisfies Record<keyof TaskItem, FieldClass>;

export const SHELL_JOB_CLASSES = {
  // Judgment call: a job id is whatever the provider uses (a pid, a shell id), so it is content, not structure.
  id: 'sensitive-content',
  label: 'sensitive-content',
  command: 'sensitive-content',
  startedAt: 'structure',
  background: 'structure',
  kind: 'structure',
} satisfies Record<keyof ShellJob, FieldClass>;

export const AGENT_STATS_CLASSES = {
  toolCalls: 'opt-in',
  tokensIn: 'opt-in',
  tokensOut: 'opt-in',
  costUSD: 'opt-in',
  linesAdded: 'opt-in',
  linesRemoved: 'opt-in',
  subagents: 'opt-in',
} satisfies Record<keyof AgentStats, FieldClass>;

export const PERMISSION_REQUEST_CLASSES = {
  id: 'control',
  provider: 'control',
  tool: 'control',
  title: 'control',
  text: 'control',
  icon: 'control',
  input: 'control',
  subagent: 'control',
  suggestions: 'control', // container: see PERMISSION_SUGGESTION_CLASSES
  questions: 'control', // container: see ASK_QUESTION_CLASSES for the shape (the class here is the stricter one)
  queued: 'control',
  createdAt: 'control',
  expiresAt: 'control',
} satisfies Record<keyof PermissionRequestInfo, FieldClass>;

export const PERMISSION_SUGGESTION_CLASSES = {
  index: 'control',
  rules: 'control',
  destination: 'control',
} satisfies Record<keyof PermissionSuggestionInfo, FieldClass>;

export const SOURCE_INFO_CLASSES = {
  provider: 'structure',
  // Judgment call: the label can name a config dir or an account ("Claude Code (~/.claude-work)").
  label: 'paths-identity',
  path: 'paths-identity',
  sessions: 'opt-in', // a count of open sessions, like AccountInfo.sessions
  ok: 'structure',
  error: 'paths-identity', // error text quotes paths
} satisfies Record<keyof SourceInfo, FieldClass>;

export const ACCOUNT_INFO_CLASSES = {
  id: 'paths-identity', // 'default' or 8 hex chars of a hash of the config dir
  provider: 'structure',
  short: 'paths-identity', // the initial of the account name
  name: 'paths-identity', // a friendly account name
  email: 'paths-identity',
  organization: 'paths-identity',
  plan: 'paths-identity',
  color: 'structure',
  // Judgment call: the overview's "sessions" is Control (the sessions list and its conversations); this field is only
  // a count of open sessions in an account, which is a stat like AgentStats, so it is the owner's call.
  sessions: 'opt-in',
  usage: 'paths-identity', // container: the overview puts plan usage with the owner's identity
  usageStatus: 'paths-identity',
} satisfies Record<keyof AccountInfo, FieldClass>;

export const ACCOUNT_USAGE_CLASSES = {
  fiveHour: 'paths-identity', // container: see USAGE_WINDOW_CLASSES
  sevenDay: 'paths-identity', // container
  source: 'paths-identity',
  noQuota: 'paths-identity',
  fetchedAt: 'paths-identity',
} satisfies Record<keyof AccountUsage, FieldClass>;

export const USAGE_WINDOW_CLASSES = {
  utilization: 'paths-identity',
  resetsAt: 'paths-identity',
} satisfies Record<keyof UsageWindow, FieldClass>;

export const PROVIDER_META_CLASSES = {
  id: 'structure',
  label: 'structure',
  color: 'structure',
  capabilities: 'structure', // container: see PROVIDER_CAPABILITIES_CLASSES
} satisfies Record<keyof ProviderMeta, FieldClass>;

export const PROVIDER_CAPABILITIES_CLASSES = {
  transcript: 'structure',
  approve: 'structure',
  message: 'structure',
  usage: 'structure',
  subagents: 'structure',
} satisfies Record<keyof ProviderCapabilities, FieldClass>;

export const FEED_ITEM_CLASSES = {
  id: 'paths-identity', // the activity's id, which embeds the agent id
  agentId: 'paths-identity',
  roomId: 'paths-identity',
  agentName: 'structure',
  roomName: 'paths-identity',
  provider: 'structure',
  account: 'paths-identity',
  activity: 'sensitive-content', // container
} satisfies Record<keyof FeedItem, FieldClass>;

export const NOTICE_CLASSES = {
  id: 'structure',
  level: 'structure',
  text: 'sensitive-content', // "arrived in <room>", "needs you in <room>: <reason>"
  agentId: 'paths-identity',
  roomId: 'paths-identity',
  at: 'structure',
} satisfies Record<keyof Notice, FieldClass>;

// ------------------------------------------------------------------------------------------------------ the walk

type Table = Readonly<Record<string, FieldClass>>;

/** Interfaces that the walk knows. Each key of a sample is looked up in the table of the interface it sits in. */
const TABLES = {
  OfficeSnapshot: OFFICE_SNAPSHOT_CLASSES,
  SnapshotMeta: SNAPSHOT_META_CLASSES,
  RoomInfo: ROOM_INFO_CLASSES,
  RoomEffect: ROOM_EFFECT_CLASSES,
  AgentInfo: AGENT_INFO_CLASSES,
  Activity: ACTIVITY_CLASSES,
  AskQuestion: ASK_QUESTION_CLASSES,
  AskOption: ASK_OPTION_CLASSES,
  TaskItem: TASK_ITEM_CLASSES,
  ShellJob: SHELL_JOB_CLASSES,
  AgentStats: AGENT_STATS_CLASSES,
  PermissionRequestInfo: PERMISSION_REQUEST_CLASSES,
  PermissionSuggestionInfo: PERMISSION_SUGGESTION_CLASSES,
  SourceInfo: SOURCE_INFO_CLASSES,
  AccountInfo: ACCOUNT_INFO_CLASSES,
  AccountUsage: ACCOUNT_USAGE_CLASSES,
  UsageWindow: USAGE_WINDOW_CLASSES,
  ProviderMeta: PROVIDER_META_CLASSES,
  ProviderCapabilities: PROVIDER_CAPABILITIES_CLASSES,
  FeedItem: FEED_ITEM_CLASSES,
  Notice: NOTICE_CLASSES,
} as const satisfies Record<string, Table>;

type TableName = keyof typeof TABLES;

/** Which interface the value under a key is (an object, or an array of them). Keys that are plain values are absent. */
const CHILDREN: Readonly<Partial<Record<TableName, Readonly<Record<string, TableName>>>>> = {
  OfficeSnapshot: { rooms: 'RoomInfo', agents: 'AgentInfo', accounts: 'AccountInfo', meta: 'SnapshotMeta' },
  SnapshotMeta: { sources: 'SourceInfo', providers: 'ProviderMeta' },
  RoomInfo: { effect: 'RoomEffect' },
  AgentInfo: { activity: 'Activity', recent: 'Activity', tasks: 'TaskItem', jobs: 'ShellJob', stats: 'AgentStats', permission: 'PermissionRequestInfo' },
  Activity: { questions: 'AskQuestion' },
  AskQuestion: { options: 'AskOption' },
  PermissionRequestInfo: { suggestions: 'PermissionSuggestionInfo', questions: 'AskQuestion' },
  AccountInfo: { usage: 'AccountUsage' },
  AccountUsage: { fiveHour: 'UsageWindow', sevenDay: 'UsageWindow' },
  ProviderMeta: { capabilities: 'ProviderCapabilities' },
  FeedItem: { activity: 'Activity' },
};

/** What a sample can be: the snapshot, or one item of the other two server messages (SSE `feed` and `notice`). */
export type ClassificationRoot = 'snapshot' | 'feed-item' | 'notice';

const ROOTS: Readonly<Record<ClassificationRoot, TableName>> = { snapshot: 'OfficeSnapshot', 'feed-item': 'FeedItem', notice: 'Notice' };

/** The class of a field: `fieldClass('AgentInfo', 'title')`. Undefined when the interface has no such field. */
export function fieldClass(table: TableName, key: string): FieldClass | undefined {
  return (TABLES[table] as Table)[key];
}

function isRecord(v: unknown): v is Record<string, unknown> {
  return typeof v === 'object' && v !== null && !Array.isArray(v);
}

/**
 * Walks a populated sample next to the tables and returns the dotted paths of the keys that no table lists, with
 * array elements written as `[]`: `agents[].newField`, `meta.sources[].extra`. It descends into nested objects and
 * into every element of an array, so a key is found wherever it sits. A key whose value is `undefined` doesn't count
 * (JSON drops it). An empty list means every key the sample has is classified.
 */
export function unclassifiedKeys(sample: unknown, root: ClassificationRoot): string[] {
  const out: string[] = [];
  const visit = (value: unknown, table: TableName, path: string): void => {
    if (Array.isArray(value)) {
      for (const item of value) visit(item, table, `${path}[]`);
      return;
    }
    if (!isRecord(value)) return;
    const known = TABLES[table] as Table;
    for (const [key, child] of Object.entries(value)) {
      if (child === undefined) continue;
      const here = path ? `${path}.${key}` : key;
      if (!Object.hasOwn(known, key)) {
        out.push(here);
        continue;
      }
      const next = CHILDREN[table]?.[key];
      if (next) visit(child, next, here);
    }
  };
  visit(sample, ROOTS[root], '');
  return out;
}
