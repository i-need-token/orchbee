import type { UsageOutcome, WorkbenchPlacement } from '../../../types/workbench-usage';
import { MINUTES_A_DAY, minuteOnClock } from './usage-clock';
import { usageModelName } from './usageModelName';

type UsageAnswer = Extract<UsageOutcome, { readonly kind: 'answered' }>['answer'];
export type UsageReport = Extract<UsageAnswer, { readonly kind: 'report' }>['report'];

/** What the page is split and narrowed by. */
export const USAGE_DIMENSIONS = [
	'agent',
	'machine',
	'model',
	'project',
	'conversation',
	'worktree',
	'writer',
	'speed',
	'account',
] as const;
export type UsageDimension = (typeof USAGE_DIMENSIONS)[number];

/** A value for each dimension. */
export function eachDimension<Value>(
	value: (dimension: UsageDimension) => Value,
): Record<UsageDimension, Value> {
	return {
		account: value('account'),
		agent: value('agent'),
		conversation: value('conversation'),
		machine: value('machine'),
		model: value('model'),
		project: value('project'),
		speed: value('speed'),
		worktree: value('worktree'),
		writer: value('writer'),
	};
}

/** The kinds of tokens, which do not overlap and differ in price. */
export const USAGE_TOKEN_KINDS = ['cacheRead', 'cacheWrite', 'input', 'output'] as const;
export type UsageTokenKind = (typeof USAGE_TOKEN_KINDS)[number];
/** What money goes to: a kind of tokens, or what is not charged by kind, such as a web search. */
export const USAGE_COST_KINDS = [...USAGE_TOKEN_KINDS, 'other'] as const;
export type UsageCostKind = (typeof USAGE_COST_KINDS)[number];

/** One of the Agents, models, projects and so on that the rows name. */
export interface UsageMember {
	/** Names it in every report, so that a choice outlives the report it was made in. */
	readonly key: string;
	/** What the records call it; empty for what they do not name. */
	readonly name: string;
	/** The Agent an account or a conversation belongs to. */
	readonly agent?: string;
	/** Where a project lies, which tells it from another of the same name. */
	readonly path?: string;
	/** The machine itself, or the one that keeps a conversation. */
	readonly machine?: WorkbenchPlacement;
	/** The machines that an account is used on. */
	readonly machines?: readonly WorkbenchPlacement[];
	/** The project a conversation or a worktree belongs to, and the worktree a conversation does. */
	readonly project?: string;
	readonly worktree?: string;
}

/** The rows of every machine in one table, ordered by time, a column for each thing they say. */
export interface UsageTable {
	readonly size: number;
	/** When each row begins, in minutes since 1970 on the person's clock. */
	readonly minute: Int32Array;
	/** The place of each row's member in `members`. */
	readonly member: Readonly<Record<UsageDimension, Uint32Array>>;
	readonly members: Readonly<Record<UsageDimension, readonly UsageMember[]>>;
	readonly requests: Float64Array;
	readonly tokens: Readonly<Record<UsageTokenKind, Float64Array>>;
	/** The part of the output that the model wrote for itself. */
	readonly thinking: Float64Array;
	/** US dollars at list price. */
	readonly cost: Readonly<Record<UsageCostKind, Float64Array>>;
	/** What the tokens from the cache would have cost more as input, in US dollars. */
	readonly saved: Float64Array;
	/** The part of the cost that a faster service took beyond the usual one, in US dollars. */
	readonly extra: Float64Array;
	/** 1 for the rows of a model without a known price. */
	readonly unpriced: Uint8Array;
	/** The first minute whose rows are of five minutes; those before it are of whole hours. */
	readonly fineFrom: number;
	/** Where Agents had deleted some of their records before anybody counted them. */
	readonly missing: readonly UsageMissing[];
}

interface UsageMissing {
	/** The places of the Agent and of the machine in `members`. */
	readonly agent: number;
	readonly machine: number;
	/** Some of what was used before this minute may be missing. */
	readonly before: number;
}

/** One machine's report. */
export interface MachineUsage {
	readonly machine: WorkbenchPlacement;
	readonly report: UsageReport;
}

/** What a machine says of its accounts, with the rest of its report or alone. */
export interface MachineAccounts {
	readonly machine: WorkbenchPlacement;
	readonly report: Pick<UsageReport, 'accounts' | 'limits'>;
}

const MILLION = 1_000_000;

type ReportedAccount = UsageReport['accounts'][number];

/**
 * Names an account on every machine where that is known, and otherwise a folder of an Agent on one
 * machine: another may hold another account in a folder of the same name.
 */
export function accountKey(
	machine: WorkbenchPlacement,
	{ agent, id, name }: ReportedAccount,
): string {
	return id === undefined ? `${machine} ${agent} ${name}` : `${agent} ${id}`;
}

interface KnownAccount {
	/** What the first of `machines` calls it. */
	readonly name: string;
	readonly machines: readonly WorkbenchPlacement[];
}

/** The accounts by their keys, each with the machines it is used on in the order of `sources`. */
export function knownAccounts(
	sources: readonly MachineAccounts[],
): ReadonlyMap<string, KnownAccount> {
	const accounts = new Map<string, KnownAccount>();
	for (const { machine, report } of sources) {
		for (const account of report.accounts) {
			const key = accountKey(machine, account);
			const { machines, name } = accounts.get(key) ?? { machines: [], name: account.name };
			// Two folders of one machine can be signed in to the same account.
			accounts.set(key, { machines: [...new Set([...machines, machine])], name });
		}
	}
	return accounts;
}

/** The members of one dimension as rows name them, each once. */
class MemberList {
	readonly #places = new Map<string, number>();
	readonly members: UsageMember[] = [];

	/** The place of `member`, which joins the list unless one of its key is there. */
	place(member: UsageMember): number {
		const known = this.#places.get(member.key);
		if (known !== undefined) return known;
		const place = this.members.push(member) - 1;
		this.#places.set(member.key, place);
		return place;
	}
}

/**
 * What names a folder on every machine: its own name and its parent's. The same repository mostly lies
 * at the same place in the home folder of each machine, whatever that folder is called.
 */
function folderEnd(path: string): string {
	return path.split(/[/\\]/u).filter(Boolean).slice(-2).join('/').toLowerCase();
}

type ReportedConversation = UsageReport['conversations'][number];

/** Names a conversation on every machine that holds it; empty where its Agent gives it no id. */
function conversationName({ agent, id }: ReportedConversation): string {
	return id === undefined ? '' : `${agent} ${id}`;
}

/** Names the day of `minute` in a conversation. Of long ago a report may say no more than the day. */
function dayName(conversation: string, minute: number): string {
	return `${conversation} ${Math.floor(minute / MINUTES_A_DAY)}`;
}

/** The names of the conversations that more than one machine holds. */
function copiedConversations(sources: readonly MachineUsage[]): ReadonlySet<string> {
	const holders = new Map<string, WorkbenchPlacement>();
	const copied = new Set<string>();
	for (const { machine, report } of sources) {
		for (const conversation of report.conversations) {
			const name = conversationName(conversation);
			if (name === '') continue;
			const holder = holders.get(name) ?? machine;
			holders.set(name, holder);
			if (holder !== machine) copied.add(name);
		}
	}
	return copied;
}

/**
 * The machine that counts for each day of the `copied` conversations. People take their records along
 * to another computer, and two systems can use one home folder, so the machines hold the same answers;
 * the one that holds the most of a day has them all.
 */
function countingMachines(
	sources: readonly MachineUsage[],
	copied: ReadonlySet<string>,
): ReadonlyMap<string, WorkbenchPlacement> {
	const machines = new Map<string, WorkbenchPlacement>();
	if (copied.size === 0) return machines;
	const most = new Map<string, number>();
	for (const { machine, report } of sources) {
		const { conversations, rows } = report;
		const names = conversations.map(conversationName);
		const days = new Map<string, number>();
		for (const [index, minute] of rows.minute.entries()) {
			const name = names[rows.conversation[index] ?? 0] ?? '';
			if (!copied.has(name)) continue;
			const day = dayName(name, minute);
			days.set(day, (days.get(day) ?? 0) + (rows.answers[index] ?? 0));
		}
		for (const [day, answers] of days) {
			if (answers <= (most.get(day) ?? -1)) continue;
			most.set(day, answers);
			machines.set(day, machine);
		}
	}
	return machines;
}

/** Where a row of a report stands: the place of the report in `sources`, and the row in it. */
type RowPlace = readonly [source: number, row: number];

/** The rows of all `sources`, each of which orders its own by time, in the order of their time. */
function* rowsByTime(sources: readonly MachineUsage[]): Generator<RowPlace> {
	const next = sources.map(() => 0);
	while (true) {
		let [first, least] = [-1, Infinity];
		for (const [source, { report }] of sources.entries()) {
			const minute = report.rows.minute[next[source] ?? 0] ?? Infinity;
			if (minute < least) [first, least] = [source, minute];
		}
		if (first === -1) return;
		const row = next[first] ?? 0;
		next[first] = row + 1;
		yield [first, row];
	}
}

/**
 * One table of the reports of several machines, whose times are all on the person's clock. An answer
 * that several of them hold counts once.
 */
export function usageTable(sources: readonly MachineUsage[]): UsageTable {
	const copied = copiedConversations(sources);
	const counting = countingMachines(sources, copied);
	const size = sources.reduce((sum, { report }) => sum + report.rows.minute.length, 0);
	const lists = eachDimension(() => new MemberList());
	const amounts = (): Float64Array => new Float64Array(size);
	const table = {
		cost: {
			cacheRead: amounts(),
			cacheWrite: amounts(),
			input: amounts(),
			other: amounts(),
			output: amounts(),
		},
		extra: amounts(),
		member: eachDimension(() => new Uint32Array(size)),
		minute: new Int32Array(size),
		requests: amounts(),
		saved: amounts(),
		thinking: amounts(),
		tokens: {
			cacheRead: amounts(),
			cacheWrite: amounts(),
			input: amounts(),
			output: amounts(),
		},
		unpriced: new Uint8Array(size),
	};
	const writers = [
		lists.writer.place({ key: 'main', name: '' }),
		lists.writer.place({ key: 'sub-agents', name: '' }),
	] as const;
	const accounts = knownAccounts(sources);
	const named = sources.map((source) => namedMembers(source, { accounts, copied, lists }));

	let at = 0;
	for (const [source, index] of rowsByTime(sources)) {
		const [names, usage] = [named[source], sources[source]];
		if (names === undefined || usage === undefined) continue;
		const { machine, report } = usage;
		const { rows } = report;
		const minute = rows.minute[index] ?? 0;
		const conversation = names.conversations[rows.conversation[index] ?? 0];
		const model = names.models[rows.model[index] ?? 0];
		// The contract admits no row without its conversation and its model.
		if (conversation === undefined || model === undefined) continue;
		if (
			conversation.copied !== null &&
			counting.get(dayName(conversation.copied, minute)) !== machine
		) {
			continue;
		}
		table.minute[at] = minute;
		table.member.account[at] = conversation.account;
		table.member.agent[at] = conversation.agent;
		table.member.conversation[at] = conversation.conversation;
		table.member.machine[at] = names.machine;
		table.member.model[at] = model.model;
		table.member.project[at] = conversation.project;
		table.member.speed[at] = model.speed;
		table.member.worktree[at] = conversation.worktree;
		table.member.writer[at] = writers[rows.subagent[index] === 1 ? 1 : 0];
		table.requests[at] = rows.answers[index] ?? 0;
		const input = rows.input[index] ?? 0;
		const cacheWrite = rows.cacheWrite[index] ?? 0;
		const cacheWriteHour = rows.cacheWriteHour[index] ?? 0;
		const cacheRead = rows.cacheRead[index] ?? 0;
		const output = rows.output[index] ?? 0;
		table.tokens.input[at] = input;
		table.tokens.cacheWrite[at] = cacheWrite + cacheWriteHour;
		table.tokens.cacheRead[at] = cacheRead;
		table.tokens.output[at] = output;
		table.thinking[at] = rows.reasoning[index] ?? 0;
		table.cost.other[at] = (rows.cost[index] ?? 0) / MILLION;
		const { price } = model;
		if (price.kind === 'listed') {
			const cost = {
				cacheRead: (cacheRead * price.cacheRead) / MILLION,
				cacheWrite:
					(cacheWrite * price.cacheWrite + cacheWriteHour * price.cacheWriteHour) / MILLION,
				input: (input * price.input) / MILLION,
				output: (output * price.output) / MILLION,
			};
			for (const kind of USAGE_TOKEN_KINDS) table.cost[kind][at] = cost[kind];
			table.saved[at] = (cacheRead * price.input) / MILLION - cost.cacheRead;
			const listed = cost.cacheRead + cost.cacheWrite + cost.input + cost.output;
			table.extra[at] = listed * (1 - 1 / model.multiple);
		}
		table.unpriced[at] = price.kind === 'unknown' ? 1 : 0;
		at += 1;
	}
	return {
		...table,
		fineFrom: sources.reduce((latest, { report }) => Math.max(latest, report.fineFrom), 0),
		members: eachDimension((dimension) => lists[dimension].members),
		missing: sources.flatMap(({ report }, source) =>
			report.missing.map(({ agent, before }) => ({
				agent: lists.agent.place({ key: agent, name: agent }),
				before: minuteOnClock(before),
				machine: named[source]?.machine ?? 0,
			})),
		),
		size: at,
	};
}

interface NamedMembersOptions {
	readonly accounts: ReadonlyMap<string, KnownAccount>;
	readonly copied: ReadonlySet<string>;
	readonly lists: Readonly<Record<UsageDimension, MemberList>>;
}

/** What the rows of one report name, by the places of the members in `lists`, which they join. */
function namedMembers(
	{ machine, report }: MachineUsage,
	{ accounts: known, copied, lists }: NamedMembersOptions,
) {
	const none = { key: '', name: '' } as const;
	const taken = new Set<string>();
	const projects = report.projects.map(({ name, path }) => {
		const end = folderEnd(path);
		// Two folders of one machine are two projects, however they are called.
		const key = taken.has(end) ? path : end;
		taken.add(end);
		return { key, name, path };
	});
	const accounts = report.accounts.map((account) => {
		const key = accountKey(machine, account);
		const { machines, name } = known.get(key) ?? { machines: [machine], name: account.name };
		return lists.account.place({ agent: account.agent, key, machines, name });
	});
	const nobody = (agent: string): number =>
		lists.account.place({ agent, key: `${machine} ${agent}`, machines: [machine], name: '' });
	return {
		conversations: report.conversations.map((reported) => {
			const { account, agent, id, project, worktree } = reported;
			const about = project === undefined ? none : (projects[project] ?? none);
			const name = conversationName(reported);
			return {
				account: (account === undefined ? undefined : accounts[account]) ?? nobody(agent),
				agent: lists.agent.place({ key: agent, name: agent }),
				conversation: lists.conversation.place({
					agent,
					key: `${agent} ${id ?? ''}`,
					machine,
					name: id ?? '',
					project: about.name,
					...(worktree !== undefined && { worktree }),
				}),
				copied: copied.has(name) ? name : null,
				project: lists.project.place(about),
				worktree: lists.worktree.place(
					worktree === undefined
						? none
						: { key: `${about.key} ${worktree}`, name: worktree, project: about.name },
				),
			};
		}),
		machine: lists.machine.place({ key: machine, machine, name: '' }),
		models: report.models.map(({ id, multiple = 1, price, speed }) => {
			const name = usageModelName(id);
			return {
				model: lists.model.place({ key: name, name }),
				multiple,
				price,
				speed: lists.speed.place({ key: speed ?? 'standard', name: '' }),
			};
		}),
	};
}
