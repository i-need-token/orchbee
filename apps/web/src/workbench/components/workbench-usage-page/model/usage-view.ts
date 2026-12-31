import {
	dayStart,
	MINUTES_A_DAY,
	MINUTES_AN_HOUR,
	monthStart,
	STEP_MINUTES,
	type UsageSpan,
	weekStart,
} from './usage-clock';
import {
	eachDimension,
	USAGE_COST_KINDS,
	USAGE_DIMENSIONS,
	USAGE_TOKEN_KINDS,
	type UsageCostKind,
	type UsageDimension,
	type UsageMember,
	type UsageTable,
	type UsageTokenKind,
} from './usage-table';

/** What the page counts, in the order it stands in wherever it does. */
export const USAGE_METRICS = ['tokens', 'cost', 'requests', 'conversations', 'cache-rate'] as const;
export type UsageMetric = (typeof USAGE_METRICS)[number];

/** The keys of the members that each narrowed dimension lets through; one not named lets all. */
export type UsageFilters = Readonly<Partial<Record<UsageDimension, ReadonlySet<string>>>>;

/** What the curve is divided by. */
export type UsageSplit = UsageDimension | 'kind';

/** What rows add up to. */
export interface UsageSums {
	readonly tokens: number;
	/** The tokens that models read: all but those they wrote. */
	readonly given: number;
	/** Those of them that came from a cache. */
	readonly cached: number;
	readonly requests: number;
	readonly conversations: number;
	/** Whether some of the conversations are several, too old to be told apart. */
	readonly folded: boolean;
	/** US dollars at list price. */
	readonly cost: number;
	/** The part of the cost that faster services took beyond the usual one. */
	readonly extra: number;
	/** Tokens of models without a known price, which `cost` leaves out. */
	readonly unpriced: number;
}

interface UsageTotal extends UsageSums {
	readonly tokensOf: Readonly<Record<UsageTokenKind, number>>;
	readonly costOf: Readonly<Record<UsageCostKind, number>>;
	/** The part of the output that models wrote for themselves. */
	readonly thinking: number;
	/** What the tokens from the cache would have cost more as input, in US dollars. */
	readonly saved: number;
}

/** What one point of the curve stands for. */
export type UsageUnit = 'step' | 'hour' | 'day' | 'week' | 'month';

export interface UsageBucket extends UsageSpan {
	/** Whether the time shown begins or ends within its unit. */
	readonly cut: 'end' | 'start' | null;
	readonly sums: UsageSums;
	/** The sums of the members of the split, by their places in the table, or of the kinds of cost. */
	readonly parts: ReadonlyMap<number, UsageSums>;
}

export interface UsageShare {
	readonly member: UsageMember;
	/** Its place among the members of its dimension. */
	readonly place: number;
	readonly sums: UsageSums;
}

export interface UsageView {
	readonly span: UsageSpan;
	readonly unit: UsageUnit;
	readonly buckets: readonly UsageBucket[];
	readonly total: UsageTotal;
	/**
	 * The members of each dimension with what they add up to. Each list shows what the other
	 * dimensions leave of it, so that the person can choose more of its members.
	 */
	readonly shares: Readonly<Record<UsageDimension, readonly UsageShare[]>>;
	/** By its place, 1 for each member of the split that was used in this time, let through or not. */
	readonly used: Uint8Array;
}

/** What the table is looked at with. */
export interface UsageLook {
	readonly filters: UsageFilters;
	readonly span: UsageSpan;
	readonly split: UsageSplit;
}

const DAYS_BY_HOUR = 3;
const DAYS_BY_DAY = 130;
const DAYS_BY_WEEK = 900;
const STEPS_SHOWN = 60;

/** What `metric` comes to; null for the rate of nothing. */
export function metricOf(sums: UsageSums, metric: UsageMetric): number | null {
	if (metric === 'cache-rate') return sums.given === 0 ? null : sums.cached / sums.given;
	return sums[metric];
}

/** Whether a conversation has one member of `split` only, so that theirs add up. */
export function ownsConversations(split: UsageSplit): boolean {
	return !['kind', 'model', 'speed', 'writer'].includes(split);
}

/** What `all` come to together. Their conversations count more than once where they have some in common. */
export function joinedSums(all: readonly UsageSums[]): UsageSums {
	const joined = new Sums();
	for (const sums of all) {
		joined.add(sums);
		joined.conversations += sums.conversations;
		joined.folded ||= sums.folded;
	}
	return joined;
}

/** What one row says, but for its conversation. */
interface RowSums {
	readonly tokens: number;
	readonly given: number;
	readonly cached: number;
	readonly requests: number;
	readonly cost: number;
	readonly extra: number;
	readonly unpriced: number;
}

/** Sums that grow with every row. */
class Sums implements UsageSums {
	tokens = 0;
	given = 0;
	cached = 0;
	requests = 0;
	conversations = 0;
	folded = false;
	cost = 0;
	extra = 0;
	unpriced = 0;

	add(row: RowSums): void {
		this.tokens += row.tokens;
		this.given += row.given;
		this.cached += row.cached;
		this.requests += row.requests;
		this.cost += row.cost;
		this.extra += row.extra;
		this.unpriced += row.unpriced;
	}

	meet(folded: boolean): void {
		this.conversations += 1;
		this.folded ||= folded;
	}
}

const NOTHING = { cached: 0, cost: 0, extra: 0, given: 0, requests: 0, tokens: 0, unpriced: 0 };

function rowSums(table: UsageTable, row: number): RowSums {
	const cached = table.tokens.cacheRead[row] ?? 0;
	const given = cached + (table.tokens.cacheWrite[row] ?? 0) + (table.tokens.input[row] ?? 0);
	const tokens = given + (table.tokens.output[row] ?? 0);
	let cost = 0;
	for (const kind of USAGE_COST_KINDS) cost += table.cost[kind][row] ?? 0;
	return {
		cached,
		cost,
		extra: table.extra[row] ?? 0,
		given,
		requests: table.requests[row] ?? 0,
		tokens,
		unpriced: table.unpriced[row] === 1 ? tokens : 0,
	};
}

/** The first row that does not begin before `minute`. */
function firstRow({ minute: minutes, size }: UsageTable, minute: number): number {
	let [low, high] = [0, size];
	while (low < high) {
		const middle = (low + high) >> 1;
		if ((minutes[middle] ?? 0) < minute) low = middle + 1;
		else high = middle;
	}
	return low;
}

/** A dimension that is narrowed, with 1 for each place that it lets through. */
interface Narrowed {
	readonly dimension: UsageDimension;
	readonly column: Uint32Array;
	readonly open: Uint8Array;
}

function narrowedBy(table: UsageTable, filters: UsageFilters): readonly Narrowed[] {
	return USAGE_DIMENSIONS.flatMap((dimension) => {
		const keys = filters[dimension];
		if (keys === undefined || keys.size === 0) return [];
		const open = Uint8Array.from(table.members[dimension], ({ key }) => (keys.has(key) ? 1 : 0));
		return [{ column: table.member[dimension], dimension, open }];
	});
}

function lets(narrowed: readonly Narrowed[], row: number): boolean {
	return narrowed.every(({ column, open }) => open[column[row] ?? 0] === 1);
}

/** What the rows of `span` that `filters` let through add up to. */
export function usageSums(table: UsageTable, span: UsageSpan, filters: UsageFilters): UsageSums {
	const narrowed = narrowedBy(table, filters);
	const sums = new Sums();
	const met = new Uint8Array(table.members.conversation.length);
	const end = firstRow(table, span.to);
	for (let row = firstRow(table, span.from); row < end; row += 1) {
		if (!lets(narrowed, row)) continue;
		sums.add(rowSums(table, row));
		const conversation = table.member.conversation[row] ?? 0;
		if (met[conversation] === 1) continue;
		met[conversation] = 1;
		sums.meet(table.members.conversation[conversation]?.name === '');
	}
	return sums;
}

/** The tokens that each member of `dimension` used in `span`, by its place. */
export function tokensByMember(
	table: UsageTable,
	dimension: UsageDimension,
	span: UsageSpan,
): Float64Array {
	const column = table.member[dimension];
	const amounts = new Float64Array(table.members[dimension].length);
	const end = firstRow(table, span.to);
	for (let row = firstRow(table, span.from); row < end; row += 1) {
		const place = column[row] ?? 0;
		amounts[place] = (amounts[place] ?? 0) + rowSums(table, row).tokens;
	}
	return amounts;
}

/** The tokens of every day that `filters` let through, by the first minute of the day. */
export function tokensByDay(table: UsageTable, filters: UsageFilters): ReadonlyMap<number, number> {
	const narrowed = narrowedBy(table, filters);
	const days = new Map<number, number>();
	for (let row = 0; row < table.size; row += 1) {
		if (!lets(narrowed, row)) continue;
		const day = dayStart(table.minute[row] ?? 0);
		days.set(day, (days.get(day) ?? 0) + rowSums(table, row).tokens);
	}
	return days;
}

/**
 * Whether the records of what `filters` let through reach back to `from`: the first of all lies no
 * later than the day after, and no Agent had deleted any since. Without them, what came after would
 * look like a rise.
 */
export function reachesBack(table: UsageTable, from: number, filters: UsageFilters): boolean {
	const first = table.size === 0 ? Infinity : (table.minute[0] ?? 0);
	const open = (dimension: 'agent' | 'machine', place: number): boolean => {
		const keys = filters[dimension];
		const key = table.members[dimension][place]?.key ?? '';
		return keys === undefined || keys.size === 0 || keys.has(key);
	};
	return (
		first < from + MINUTES_A_DAY &&
		table.missing.every(
			({ agent, before, machine }) =>
				before <= from || !open('agent', agent) || !open('machine', machine),
		)
	);
}

/** The unit whose points make a curve of `span`: enough to see its shape, few enough to point at. */
function unitOf({ from, to }: UsageSpan, fineFrom: number): UsageUnit {
	const length = to - from;
	if (length <= STEPS_SHOWN * STEP_MINUTES && from >= fineFrom) return 'step';
	if (length <= DAYS_BY_HOUR * MINUTES_A_DAY) return 'hour';
	if (length <= DAYS_BY_DAY * MINUTES_A_DAY) return 'day';
	return length <= DAYS_BY_WEEK * MINUTES_A_DAY ? 'week' : 'month';
}

/** The first minute of the unit that `minute` is in. */
function unitStart(unit: UsageUnit, minute: number): number {
	switch (unit) {
		case 'step':
			return minute - (minute % STEP_MINUTES);
		case 'hour':
			return minute - (minute % MINUTES_AN_HOUR);
		case 'day':
			return dayStart(minute);
		case 'week':
			return weekStart(minute);
		case 'month':
			return monthStart(minute);
	}
}

/** The first minute of the unit after the one that starts at `start`. */
function nextUnit(unit: UsageUnit, start: number): number {
	switch (unit) {
		case 'step':
			return start + STEP_MINUTES;
		case 'hour':
			return start + MINUTES_AN_HOUR;
		case 'day':
			return start + MINUTES_A_DAY;
		case 'week':
			return start + 7 * MINUTES_A_DAY;
		case 'month':
			return monthStart(start, 1);
	}
}

interface GrowingBucket extends UsageBucket {
	readonly sums: Sums;
	readonly parts: Map<number, Sums>;
}

function emptyBuckets(unit: UsageUnit, { from, to }: UsageSpan): readonly GrowingBucket[] {
	const buckets: GrowingBucket[] = [];
	for (let start = unitStart(unit, from); start < to;) {
		const end = nextUnit(unit, start);
		let cut: UsageBucket['cut'] = null;
		if (start < from) cut = 'start';
		else if (end > to) cut = 'end';
		buckets.push({
			cut,
			from: Math.max(start, from),
			parts: new Map(),
			sums: new Sums(),
			to: Math.min(end, to),
		});
		start = end;
	}
	return buckets;
}

/** What `span` is cut into by pieces of `grain` minutes, which begin with the days or the weeks. */
function emptyGrains({ from, to }: UsageSpan, grain: number): readonly GrowingBucket[] {
	const buckets: GrowingBucket[] = [];
	const first = grain > MINUTES_A_DAY ? weekStart(from) : dayStart(from);
	for (let start = first + Math.floor((from - first) / grain) * grain; start < to; start += grain) {
		buckets.push({
			cut: null,
			from: Math.max(start, from),
			parts: new Map(),
			sums: new Sums(),
			to: Math.min(start + grain, to),
		});
	}
	return buckets;
}

/** What `look` lets through for every `grain` minutes of its time, for a chart finer than its units. */
export function usageGrains(
	table: UsageTable,
	{ filters, span, split }: UsageLook,
	grain: number,
): readonly UsageBucket[] {
	const buckets = emptyGrains(span, grain);
	const narrowed = narrowedBy(table, filters);
	const divided = split === 'kind' ? null : table.member[split];
	/** The piece that each conversation was last met in, counted from 1. */
	const met = new Uint32Array(table.members.conversation.length);
	let at = 0;
	const end = firstRow(table, span.to);
	for (let row = firstRow(table, span.from); row < end; row += 1) {
		if (!lets(narrowed, row)) continue;
		const minute = table.minute[row] ?? 0;
		while (minute >= (buckets[at]?.to ?? Infinity)) at += 1;
		const bucket = buckets[at];
		if (bucket === undefined) continue;
		const conversation = table.member.conversation[row] ?? 0;
		const first = met[conversation] !== at + 1;
		met[conversation] = at + 1;
		const said = rowSums(table, row);
		bucket.sums.add(said);
		if (first) bucket.sums.meet(false);
		if (divided === null) {
			addKinds(bucket.parts, table, row);
			continue;
		}
		const part = partOf(bucket.parts, divided[row] ?? 0);
		part.add(said);
		if (first) part.meet(false);
	}
	return buckets;
}

/** The members of one dimension with what each adds up to so far. */
class Shares {
	readonly #column: Uint32Array;
	readonly #conversations: number;
	readonly #members: readonly UsageMember[];
	/** 1 for each conversation that a member has met, the members one after another. */
	readonly #met: Uint8Array;
	readonly #sums: (Sums | undefined)[];

	constructor(table: UsageTable, dimension: UsageDimension) {
		this.#column = table.member[dimension];
		this.#members = table.members[dimension];
		this.#conversations = table.members.conversation.length;
		// Every conversation is a member of its own and meets no other.
		const apart = dimension === 'conversation' ? 0 : this.#members.length;
		this.#met = new Uint8Array(apart * this.#conversations);
		this.#sums = Array.from({ length: this.#members.length });
	}

	add(row: number, said: RowSums, conversation: number, folded: boolean): void {
		const place = this.#column[row] ?? 0;
		let sums = this.#sums[place];
		const first = sums === undefined;
		sums ??= new Sums();
		this.#sums[place] = sums;
		sums.add(said);
		if (this.#met.length === 0) {
			if (first) sums.meet(folded);
			return;
		}
		const at = place * this.#conversations + conversation;
		if (this.#met[at] === 1) return;
		this.#met[at] = 1;
		sums.meet(folded);
	}

	list(): readonly UsageShare[] {
		return this.#members.flatMap((member, place) => {
			const sums = this.#sums[place];
			return sums === undefined ? [] : [{ member, place, sums }];
		});
	}
}

/** Adds up what `look` lets through, along every dimension and over its time, in one pass. */
export function usageView(table: UsageTable, { filters, span, split }: UsageLook): UsageView {
	const unit = unitOf(span, table.fineFrom);
	const buckets = emptyBuckets(unit, span);
	const narrowed = narrowedBy(table, filters);
	const shares = eachDimension((dimension) => new Shares(table, dimension));
	const total = new Sums();
	const tokensOf = { cacheRead: 0, cacheWrite: 0, input: 0, output: 0 };
	const costOf = { cacheRead: 0, cacheWrite: 0, input: 0, other: 0, output: 0 };
	let [saved, thinking] = [0, 0];
	/** The bucket that each conversation was last met in, counted from 1. */
	const met = new Uint32Array(table.members.conversation.length);
	const divided = split === 'kind' ? null : table.member[split];
	const used = new Uint8Array(split === 'kind' ? 0 : table.members[split].length);
	let at = 0;
	const end = firstRow(table, span.to);
	for (let row = firstRow(table, span.from); row < end; row += 1) {
		if (divided !== null) used[divided[row] ?? 0] = 1;
		let missed: UsageDimension | null = null;
		let misses = 0;
		for (const { column, dimension, open } of narrowed) {
			if (open[column[row] ?? 0] === 1) continue;
			misses += 1;
			missed = dimension;
		}
		if (misses > 1) continue;
		const said = rowSums(table, row);
		const conversation = table.member.conversation[row] ?? 0;
		const folded = table.members.conversation[conversation]?.name === '';
		// A row that one dimension leaves out still counts in the list of that dimension.
		if (missed !== null) {
			shares[missed].add(row, said, conversation, folded);
			continue;
		}
		for (const dimension of USAGE_DIMENSIONS) {
			shares[dimension].add(row, said, conversation, folded);
		}
		total.add(said);
		thinking += table.thinking[row] ?? 0;
		saved += table.saved[row] ?? 0;
		for (const kind of USAGE_TOKEN_KINDS) tokensOf[kind] += table.tokens[kind][row] ?? 0;
		for (const kind of USAGE_COST_KINDS) costOf[kind] += table.cost[kind][row] ?? 0;
		if (met[conversation] === 0) total.meet(folded);

		const minute = table.minute[row] ?? 0;
		while (minute >= (buckets[at]?.to ?? Infinity)) at += 1;
		const bucket = buckets[at];
		if (bucket === undefined) continue;
		const first = met[conversation] !== at + 1;
		met[conversation] = at + 1;
		bucket.sums.add(said);
		if (first) bucket.sums.meet(folded);
		if (divided === null) {
			addKinds(bucket.parts, table, row);
			continue;
		}
		const part = partOf(bucket.parts, divided[row] ?? 0);
		part.add(said);
		if (first) part.meet(folded);
	}
	return {
		buckets,
		shares: eachDimension((dimension) => shares[dimension].list()),
		span,
		total: { ...total, costOf, saved, thinking, tokensOf },
		unit,
		used,
	};
}

function partOf(parts: Map<number, Sums>, place: number): Sums {
	const known = parts.get(place);
	if (known !== undefined) return known;
	const part = new Sums();
	parts.set(place, part);
	return part;
}

/** Counts a row in the parts of its kinds of cost, which its requests and conversation have none of. */
function addKinds(parts: Map<number, Sums>, table: UsageTable, row: number): void {
	for (const [place, kind] of USAGE_COST_KINDS.entries()) {
		const cost = table.cost[kind][row] ?? 0;
		const tokens = kind === 'other' ? 0 : (table.tokens[kind][row] ?? 0);
		if (cost === 0 && tokens === 0) continue;
		partOf(parts, place).add({ ...NOTHING, cost, tokens });
	}
}
