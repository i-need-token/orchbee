import type { GitGraphCommits } from '../../file-session';
import type { GraphOrder } from '../model/graph-view-options';

/** Rows to take from, the newest first and, of equally old ones, the one put in first. */
class NewestFirst {
	readonly #rows: Int32Array;
	readonly #times: Float64Array;
	#size = 0;

	public constructor(times: Float64Array) {
		this.#times = times;
		this.#rows = new Int32Array(times.length + 1);
	}

	public put(row: number): void {
		const rows = this.#rows;
		this.#size += 1;
		let at = this.#size;
		while (at > 1 && this.#isBefore(row, rows[at >> 1] ?? 0)) {
			rows[at] = rows[at >> 1] ?? 0;
			at >>= 1;
		}
		rows[at] = row;
	}

	public take(): number | undefined {
		if (this.#size === 0) return undefined;
		const rows = this.#rows;
		const first = rows[1];
		const moved = rows[this.#size] ?? 0;
		this.#size -= 1;
		let at = 1;
		for (let child = 2; child <= this.#size; child = at * 2) {
			if (child < this.#size && this.#isBefore(rows[child + 1] ?? 0, rows[child] ?? 0)) child += 1;
			if (!this.#isBefore(rows[child] ?? 0, moved)) break;
			rows[at] = rows[child] ?? 0;
			at = child;
		}
		rows[at] = moved;
		return first;
	}

	#isBefore(one: number, other: number): boolean {
		const difference = (this.#times[one] ?? 0) - (this.#times[other] ?? 0);
		return difference > 0 || (difference === 0 && one < other);
	}
}

/** The commits made on one, however far up, a 1 for each; the walk may list them in any order. */
function madeOn({ count, parents, parentStarts }: GitGraphCommits, row: number): Uint8Array {
	const found = new Uint8Array(count);
	const starts = new Int32Array(count + 2);
	for (const parent of parents) {
		if (parent >= 0) starts[parent + 2] = (starts[parent + 2] ?? 0) + 1;
	}
	for (let at = 2; at < starts.length; at += 1) {
		starts[at] = (starts[at] ?? 0) + (starts[at - 1] ?? 0);
	}
	// Each start moves on as its commit's children are filled in, and ends up where they began.
	const children = new Int32Array(parents.length);
	for (let child = 0; child < count; child += 1) {
		const end = parentStarts[child + 1] ?? 0;
		for (let at = parentStarts[child] ?? 0; at < end; at += 1) {
			const parent = parents[at] ?? -1;
			if (parent < 0) continue;
			const place = starts[parent + 1] ?? 0;
			children[place] = child;
			starts[parent + 1] = place + 1;
		}
	}
	const open = [row];
	for (let at = open.pop(); at !== undefined; at = open.pop()) {
		for (let place = starts[at] ?? 0; place < (starts[at + 1] ?? 0); place += 1) {
			const child = children[place] ?? 0;
			if (found[child] === 1) continue;
			found[child] = 1;
			open.push(child);
		}
	}
	return found;
}

/** The row of a commit in a walk; -1 where it is not in it. */
function rowNamed({ count, nameLength, names }: GitGraphCommits, name: string | null): number {
	if (name === null) return -1;
	const wanted = Uint8Array.from({ length: nameLength }, (_, at) =>
		Number.parseInt(name.slice(2 * at, 2 * at + 2), 16),
	);
	for (let row = 0; row < count; row += 1) {
		let same = 0;
		while (same < nameLength && names[row * nameLength + same] === wanted[same]) same += 1;
		if (same === nameLength) return row;
	}
	return -1;
}

/** The rows of a walk from top to bottom, every commit above its parents. */
function rowsInOrder(commits: GitGraphCommits, order: GraphOrder, head: string | null): Int32Array {
	const { count, parents, parentStarts, times } = commits;
	/** How many commits made on each one are still to come. */
	const waiting = new Int32Array(count);
	for (const parent of parents) if (parent >= 0) waiting[parent] = (waiting[parent] ?? 0) + 1;
	const rows = new Int32Array(count);
	let filled = 0;
	/** Lists a commit and hands on those that only waited for it. */
	const list = (row: number, next: (parent: number) => void): void => {
		rows[filled] = row;
		filled += 1;
		const end = parentStarts[row + 1] ?? 0;
		for (let at = parentStarts[row] ?? 0; at < end; at += 1) {
			const parent = parents[at] ?? -1;
			if (parent < 0) continue;
			waiting[parent] = (waiting[parent] ?? 0) - 1;
			if (waiting[parent] === 0) next(parent);
		}
	};
	if (order === 'date') {
		const newest = new NewestFirst(times);
		for (let row = 0; row < count; row += 1) if (waiting[row] === 0) newest.put(row);
		const put = (row: number): void => newest.put(row);
		for (let row = newest.take(); row !== undefined; row = newest.take()) list(row, put);
		return rows;
	}
	// The one that came last is taken first, so that a merge is followed by what it brought in, and
	// that by the commit the branch was made from.
	const stack = new Int32Array(count);
	let size = 0;
	const push = (row: number): void => {
		stack[size] = row;
		size += 1;
	};
	const isTip = waiting.map((left) => (left === 0 ? 1 : 0));
	const from = (tip: number): void => {
		if (isTip[tip] !== 1) return;
		isTip[tip] = 0;
		push(tip);
		while (size > 0) {
			size -= 1;
			list(stack[size] ?? 0, push);
		}
	};
	const headRow = rowNamed(commits, head);
	if (headRow !== -1) {
		if (isTip[headRow] !== 1) {
			const later = madeOn(commits, headRow);
			for (let tip = 0; tip < count; tip += 1) if (later[tip] === 1) from(tip);
		}
		from(headRow);
	}
	for (let tip = 0; tip < count; tip += 1) from(tip);
	return rows;
}

/**
 * Sorts the commits of a walk for a graph, every one above its parents: by date, or with each branch in
 * one piece. What is checked out then stands as far up as it can, below only what was made on it; the
 * other branches follow from the one worked on last, as the walk lists the newest commits first.
 */
export function orderCommits(
	commits: GitGraphCommits,
	order: GraphOrder,
	head: string | null,
): GitGraphCommits {
	const { count, nameLength, names, parents, parentStarts, times } = commits;
	const rows = rowsInOrder(commits, order, head);
	const places = new Int32Array(count);
	for (let place = 0; place < count; place += 1) places[rows[place] ?? 0] = place;

	const words = nameLength / Uint32Array.BYTES_PER_ELEMENT;
	const from = new Uint32Array(names.slice().buffer);
	const to = new Uint32Array(from.length);
	const orderedParents = new Int32Array(parents.length);
	const orderedStarts = new Int32Array(count + 1);
	const orderedTimes = new Float64Array(count);
	let filled = 0;
	for (let place = 0; place < count; place += 1) {
		const row = rows[place] ?? 0;
		for (let word = 0; word < words; word += 1) {
			to[place * words + word] = from[row * words + word] ?? 0;
		}
		orderedStarts[place] = filled;
		orderedTimes[place] = times[row] ?? 0;
		const end = parentStarts[row + 1] ?? 0;
		for (let at = parentStarts[row] ?? 0; at < end; at += 1) {
			const parent = parents[at] ?? -1;
			orderedParents[filled] = parent < 0 ? -1 : (places[parent] ?? -1);
			filled += 1;
		}
	}
	orderedStarts[count] = filled;
	return {
		count,
		nameLength,
		names: new Uint8Array(to.buffer),
		parents: orderedParents,
		parentStarts: orderedStarts,
		times: orderedTimes,
	};
}
