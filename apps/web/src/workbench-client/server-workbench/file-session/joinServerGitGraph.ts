import type { GitGraph, GitGraphCommits, GitGraphRef } from '../../../file-session';
import type { ServerGitGraphChanges } from './decodeServerGitGraph';

/** The row of a commit that has none. */
const NO_ROW = -1;
const WORD_BYTES = 4;
const WORD_DIGITS = 8;

/** Finds rows by the names of their commits, whose first bytes are uniform enough to place them. */
class RowsByName {
	readonly #mask: number;
	readonly #nameLength: number;
	readonly #names: DataView;
	/** The rows plus one, each at the place its name gives, or the next free one. */
	readonly #slots: Int32Array;
	readonly #sought: DataView;

	public constructor({ count, nameLength, names }: GitGraphCommits) {
		let size = 16;
		while (size < count * 2) size *= 2;
		this.#mask = size - 1;
		this.#nameLength = nameLength;
		this.#names = new DataView(names.buffer, names.byteOffset, names.byteLength);
		this.#slots = new Int32Array(size);
		this.#sought = new DataView(new ArrayBuffer(nameLength));
		for (let row = 0; row < count; row += 1) {
			const slot = this.#slotOf(this.#names, row * nameLength);
			this.#slots[slot] = row + 1;
		}
	}

	/** The row of the commit a full name names. */
	public find(name: string): number {
		if (name.length !== this.#nameLength * 2) return NO_ROW;
		for (let at = 0; at < this.#nameLength; at += WORD_BYTES) {
			const digits = name.slice(at * 2, at * 2 + WORD_DIGITS);
			this.#sought.setUint32(at, Number.parseInt(digits, 16));
		}
		return (this.#slots[this.#slotOf(this.#sought, 0)] ?? 0) - 1;
	}

	/** Where the row that has the name at `start` is, or a free place for it. */
	#slotOf(names: DataView, start: number): number {
		for (let slot = names.getInt32(start) & this.#mask; ; slot = (slot + 1) & this.#mask) {
			const row = (this.#slots[slot] ?? 0) - 1;
			if (row === NO_ROW || this.#isNamed(row, names, start)) return slot;
		}
	}

	#isNamed(row: number, names: DataView, start: number): boolean {
		for (let at = 0; at < this.#nameLength; at += WORD_BYTES) {
			if (this.#names.getInt32(row * this.#nameLength + at) !== names.getInt32(start + at)) {
				return false;
			}
		}
		return true;
	}
}

/** The rows of both lists as one, the second's after the first's; the first's parents are as given. */
function concatenated(first: GitGraphCommits, second: GitGraphCommits): GitGraphCommits {
	const count = first.count + second.count;
	const names = new Uint8Array(first.names.length + second.names.length);
	names.set(first.names);
	names.set(second.names, first.names.length);
	const times = new Float64Array(count);
	times.set(first.times);
	times.set(second.times, first.count);
	const parents = new Int32Array(first.parents.length + second.parents.length);
	parents.set(first.parents);
	for (let at = 0; at < second.parents.length; at += 1) {
		const parent = second.parents[at] ?? NO_ROW;
		parents[first.parents.length + at] = parent === NO_ROW ? NO_ROW : first.count + parent;
	}
	const parentStarts = new Int32Array(count + 1);
	parentStarts.set(first.parentStarts);
	for (let row = 0; row < second.count; row += 1) {
		const end = second.parentStarts[row + 1] ?? 0;
		parentStarts[first.count + row + 1] = first.parents.length + end;
	}
	return { count, nameLength: first.nameLength, names, parents, parentStarts, times };
}

/** Marks with 1 each row that one of `tips` reaches. */
function reachedRows(
	{ count, parents, parentStarts }: GitGraphCommits,
	tips: readonly number[],
): Uint8Array {
	const marks = new Uint8Array(count);
	const waiting = new Int32Array(count);
	let left = 0;
	const reach = (row: number): void => {
		if (row === NO_ROW || marks[row] === 1) return;
		marks[row] = 1;
		waiting[left] = row;
		left += 1;
	};
	for (const tip of tips) reach(tip);
	while (left > 0) {
		left -= 1;
		const row = waiting[left] ?? 0;
		const end = parentStarts[row + 1] ?? 0;
		for (let at = parentStarts[row] ?? 0; at < end; at += 1) reach(parents[at] ?? NO_ROW);
	}
	return marks;
}

/** The marked rows alone, in the order they stand; what they were taken from when all are marked. */
function markedRows(commits: GitGraphCommits, marks: Uint8Array): GitGraphCommits {
	const { count, nameLength } = commits;
	/** Where each row stands in the result. */
	const places = new Int32Array(count).fill(NO_ROW);
	const parentStarts = new Int32Array(count + 1);
	let edges = 0;
	let kept = 0;
	for (let row = 0; row < count; row += 1) {
		if (marks[row] !== 1) continue;
		places[row] = kept;
		kept += 1;
		edges += (commits.parentStarts[row + 1] ?? 0) - (commits.parentStarts[row] ?? 0);
		parentStarts[kept] = edges;
	}
	if (kept === count) return commits;

	const names = new Uint8Array(kept * nameLength);
	const parents = new Int32Array(edges);
	const times = new Float64Array(kept);
	let end = 0;
	for (let start = 0; start < count; start = end) {
		while (end < count && marks[end] === marks[start]) end += 1;
		const place = places[start] ?? NO_ROW;
		if (place === NO_ROW) continue;
		names.set(commits.names.subarray(start * nameLength, end * nameLength), place * nameLength);
		times.set(commits.times.subarray(start, end), place);
		const firstEdge = commits.parentStarts[start] ?? 0;
		const edgeCount = (commits.parentStarts[end] ?? 0) - firstEdge;
		const at = parentStarts[place] ?? 0;
		for (let edge = 0; edge < edgeCount; edge += 1) {
			const parent = commits.parents[firstEdge + edge] ?? NO_ROW;
			parents[at + edge] = parent === NO_ROW ? NO_ROW : (places[parent] ?? NO_ROW);
		}
	}
	return {
		count: kept,
		nameLength,
		names,
		parents,
		parentStarts: parentStarts.slice(0, kept + 1),
		times,
	};
}

/**
 * The commits of a graph after `changes`: the ones those add, then the earlier ones that a tip still
 * reaches. Null when a tip has no row though no commit was left out.
 */
function joinCommits(
	previous: GitGraph,
	{ commits: added, outside }: ServerGitGraphChanges,
	tips: readonly string[],
): GitGraphCommits | null {
	const sameHash = added.nameLength === previous.commits.nameLength;
	if (!sameHash && added.count > 0 && previous.commits.count > 0) return null;
	const listed = added.count === 0 ? previous.commits : concatenated(added, previous.commits);
	const rows = new RowsByName(listed);
	for (let at = 0; at < added.parents.length; at += 1) {
		const name = outside[NO_ROW - 1 - (listed.parents[at] ?? NO_ROW)];
		if (name !== undefined) listed.parents[at] = rows.find(name);
	}
	const tipRows = tips.map((tip) => rows.find(tip));
	if (!previous.more && tipRows.includes(NO_ROW)) return null;
	return markedRows(listed, reachedRows(listed, tipRows));
}

/**
 * The graph a difference makes of an earlier one: what reading it whole gives, with the added commits
 * first and the earlier ones in their order. Null when the two do not fit, and only reading it whole
 * can tell.
 */
export function joinServerGitGraph(
	previous: GitGraph,
	changes: ServerGitGraphChanges,
): GitGraph | null {
	const { head, refsTruncated, remotes, shallow, stashes, state, visited } = changes;
	if (changes.base !== previous.state) return null;
	const byName = new Map(previous.refs.map((ref) => [ref.name, ref]));
	for (const name of changes.removed) byName.delete(name);
	for (const ref of changes.refs) byName.set(ref.name, ref);
	const refs: GitGraphRef[] = [...byName.values()];
	refs.sort((one, other) => (one.name < other.name ? -1 : 1));
	const tips = [...refs.map(({ commit }) => commit), ...stashes.map(({ base }) => base)];
	if (head.commit !== null) tips.push(head.commit);
	const commits = joinCommits(previous, changes, tips);
	if (commits === null) return null;
	const { more } = previous;
	return {
		commits,
		head,
		kind: 'graph',
		more,
		refs,
		refsTruncated,
		remotes,
		shallow,
		stashes,
		state,
		visited,
	};
}
