import type { GitGraph, GitGraphCommits } from '../../../file-session';
import { gitGraphContentSchema } from './files-contract';

/** What differs from the graph a request named, its rows as they would be in a graph of their own. */
export interface ServerGitGraphChanges extends Omit<GitGraph, 'kind' | 'more'> {
	/** The `state` of the graph it differs from. */
	readonly base: string;
	readonly kind: 'changes';
	/** The names of parents that have no row here; the first is -2 in `parents`, the next -3. */
	readonly outside: readonly string[];
	/** The names of the references that are gone; `refs` holds only those added or changed. */
	readonly removed: readonly string[];
}

const SHA1_DIGITS = 40;
const SHA256_DIGITS = 64;
/** What stands in `parents` for the row of a commit the walk did not reach. */
const UNREACHED = -1;
/** What stands for the value of a character that is no digit: more than any digit's bits hold. */
const NO_DIGIT = 0x10;
/** The value of each lowercase hexadecimal digit, by its character code. */
const DIGIT_VALUES = Uint8Array.from({ length: 128 }, (_, code) => {
	const value = '0123456789abcdef'.indexOf(String.fromCharCode(code));
	return value < 0 ? NO_DIGIT : value;
});
const utf8 = new TextDecoder('utf-8', { fatal: true, ignoreBOM: true });

/** The bytes of names written one after another; null when a character is no lowercase digit. */
function nameBytes(names: string): Uint8Array | null {
	const bytes = new Uint8Array(names.length / 2);
	let seen = 0;
	for (let at = 0; at < bytes.length; at += 1) {
		const high = DIGIT_VALUES[names.charCodeAt(at * 2)] ?? NO_DIGIT;
		const low = DIGIT_VALUES[names.charCodeAt(at * 2 + 1)] ?? NO_DIGIT;
		seen |= high | low;
		bytes[at] = (high << 4) | low;
	}
	return seen < NO_DIGIT ? bytes : null;
}

/** The committer times of rows, each written as the difference from the one before it. */
function rowTimes(differences: readonly unknown[]): Float64Array | null {
	const times = new Float64Array(differences.length);
	let time = 0;
	for (let row = 0; row < differences.length; row += 1) {
		const difference = differences[row];
		if (typeof difference !== 'number') return null;
		time += difference;
		if (!Number.isSafeInteger(time)) return null;
		times[row] = time;
	}
	return times;
}

/** Reads a parent that is written as something else than its distance; null for what it cannot be. */
type ReadElsewhere = (written: unknown) => number | null;

/** The row a parent of the commit in `row` is written as; null for none there can be. */
function parentRow(
	written: unknown,
	row: number,
	count: number,
	elsewhere: ReadElsewhere,
): number | null {
	if (typeof written !== 'number') return elsewhere(written);
	const parent = row + written;
	const isRow = Number.isInteger(written) && parent !== row && parent >= 0 && parent < count;
	return isRow ? parent : null;
}

/** The rows of names of `digits`; null when names, parents and times do not fit together. */
function graphCommits(
	written: {
		readonly names: string;
		readonly parents: readonly unknown[];
		readonly times: readonly unknown[];
	},
	digits: number,
	elsewhere: ReadElsewhere,
): GitGraphCommits | null {
	const count = written.parents.length;
	if (written.names.length !== count * digits || written.times.length !== count) return null;
	const names = nameBytes(written.names);
	const times = rowTimes(written.times);
	if (names === null || times === null) return null;

	let edges = 0;
	for (const parents of written.parents) {
		if (parents !== 0) edges += Array.isArray(parents) ? parents.length : 1;
	}
	const rows = new Int32Array(edges);
	const parentStarts = new Int32Array(count + 1);
	let filled = 0;
	for (let row = 0; row < count; row += 1) {
		const parents = written.parents[row];
		if (Array.isArray(parents)) {
			if (parents.length < 2) return null;
			for (const parent of parents) {
				const at = parentRow(parent, row, count, elsewhere);
				if (at === null) return null;
				rows[filled] = at;
				filled += 1;
			}
		} else if (parents !== 0) {
			const at = parentRow(parents, row, count, elsewhere);
			if (at === null) return null;
			rows[filled] = at;
			filled += 1;
		}
		parentStarts[row + 1] = filled;
	}
	return { count, nameLength: digits / 2, names, parents: rows, parentStarts, times };
}

/** Every full name a document gives besides those of its rows. */
function namesBeside({
	head,
	refs,
	stashes,
}: Pick<GitGraph, 'head' | 'refs' | 'stashes'>): readonly string[] {
	return [
		head.commit,
		...refs.flatMap(({ commit, object }) => [commit, object]),
		...stashes.flatMap(({ base, commit, untracked }) => [base, commit, untracked]),
	].filter((name) => name !== null);
}

/**
 * Reads the content of a `git.graph` transfer; null when it breaks the contract: a member that is
 * not as `schemas/files` states it, a name that is not of the repository's hash, or names, parents
 * and times that do not fit together. A graph has up to a million rows, which are checked and
 * converted here in one pass instead of by a schema.
 */
export function decodeServerGitGraph(
	content: Uint8Array,
): GitGraph | ServerGitGraphChanges | { readonly kind: 'unchanged' } | null {
	let json: unknown;
	try {
		json = JSON.parse(utf8.decode(content));
	} catch {
		return null;
	}
	const parsed = gitGraphContentSchema.safeParse(json);
	if (!parsed.success) return null;
	if (parsed.data.kind === 'unchanged') return parsed.data;
	const { names, parents, times, ...facts } = parsed.data;
	const beside = namesBeside(facts);
	const digits =
		parents.length === 0 ? (beside[0]?.length ?? SHA1_DIGITS) : names.length / parents.length;
	if (digits !== SHA1_DIGITS && digits !== SHA256_DIGITS) return null;
	if (beside.some((name) => name.length !== digits)) return null;
	if (facts.kind === 'graph') {
		const commits = graphCommits({ names, parents, times }, digits, (parent) =>
			parent === null ? UNREACHED : null,
		);
		return commits === null ? null : { ...facts, commits };
	}
	const outside: string[] = [];
	const commits = graphCommits({ names, parents, times }, digits, (parent) => {
		if (typeof parent !== 'string' || parent.length !== digits) return null;
		return nameBytes(parent) === null ? null : UNREACHED - outside.push(parent);
	});
	return commits === null ? null : { ...facts, commits, outside };
}
