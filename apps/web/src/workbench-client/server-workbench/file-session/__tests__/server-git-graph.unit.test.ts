import fc from 'fast-check';
import { describe, expect, it } from 'vitest';

import { memoryCommitName, type GitGraph } from '../../../../file-session';
import { decodeServerGitGraph } from '../decodeServerGitGraph';
import { joinServerGitGraph } from '../joinServerGitGraph';

const encoder = new TextEncoder();
const decode = (document: unknown): ReturnType<typeof decodeServerGitGraph> =>
	decodeServerGitGraph(encoder.encode(JSON.stringify(document)));

interface ModelCommit {
	readonly name: string;
	/** By their place among the commits, which only names earlier ones. */
	readonly parents: readonly number[];
	readonly time: number;
}

/** What a repository's references name at one time, by the places of the commits. */
interface ModelState {
	readonly branches: Readonly<Record<string, number>>;
	readonly head: number | null;
	readonly stashes: readonly number[];
}

interface Model {
	readonly commits: readonly ModelCommit[];
	readonly states: readonly ModelState[];
}

const place = fc.nat({ max: 1000 });
const modelArbitrary: fc.Arbitrary<Model> = fc
	.record({
		commits: fc.array(
			fc.record({
				parents: fc.array(place, { maxLength: 3 }),
				// A clock that ran back puts a parent above its child.
				step: fc.integer({ max: 100, min: -60 }),
			}),
			{ maxLength: 24, minLength: 1 },
		),
		states: fc.array(
			fc.record({
				branches: fc.dictionary(fc.constantFrom('a', 'b', 'c', 'd', 'e'), place),
				head: fc.option(place),
				stashes: fc.array(place, { maxLength: 2 }),
			}),
			{ maxLength: 4, minLength: 2 },
		),
	})
	.map(({ commits, states }) => {
		let time = 1_766_400_000;
		const at = (any: number): number => any % commits.length;
		return {
			commits: commits.map(({ parents, step }, index) => {
				time += step;
				const earlier = index === 0 ? [] : parents.map((parent) => parent % index);
				return { name: memoryCommitName(`commit ${index}`), parents: [...new Set(earlier)], time };
			}),
			states: states.map(({ branches, head, stashes }) => ({
				branches: Object.fromEntries(
					Object.entries(branches).map(([name, commit]) => [name, at(commit)]),
				),
				head: head === null ? null : at(head),
				stashes: stashes.map(at),
			})),
		};
	});

const tipsOf = ({ branches, head, stashes }: ModelState): number[] => [
	...Object.values(branches),
	...stashes,
	...(head === null ? [] : [head]),
];

function reach({ commits }: Model, tips: readonly number[]): Set<number> {
	const reached = new Set<number>();
	const waiting = [...tips];
	for (let commit = waiting.pop(); commit !== undefined; commit = waiting.pop()) {
		if (reached.has(commit)) continue;
		reached.add(commit);
		waiting.push(...(commits[commit]?.parents ?? []));
	}
	return reached;
}

const nameOf = ({ commits }: Model, commit: number): string => commits[commit]?.name ?? '';

function refsOf(model: Model, { branches }: ModelState) {
	return Object.keys(branches)
		.sort()
		.map((name) => ({
			commit: nameOf(model, branches[name] ?? 0),
			name: `refs/heads/${name}`,
			time: (model.commits[branches[name] ?? 0]?.time ?? 0) * 1000,
		}));
}

/** What a document of the state at `index` says besides references and rows. */
function factsOf(model: Model, index: number) {
	const state = model.states[index];
	return {
		head: {
			branch: 'refs/heads/a',
			commit: typeof state?.head === 'number' ? nameOf(model, state.head) : undefined,
		},
		refsTruncated: false,
		remotes: [],
		shallow: false,
		stashes: (state?.stashes ?? []).map((base, stash) => ({
			base: nameOf(model, base),
			commit: memoryCommitName(`stash ${index} ${stash}`),
			index: stash,
			message: 'WIP',
			time: 0,
		})),
		state: `state-${index}`,
		visited: [],
	};
}

/** Rows as the contract writes them, the newest first; a parent that is not among them by name. */
function rowsOf({ commits }: Model, listed: ReadonlySet<number>) {
	const timeOf = (commit: number): number => commits[commit]?.time ?? 0;
	const order = [...listed].sort((one, other) => timeOf(other) - timeOf(one));
	const parents = order.map((commit, row) => {
		const written = (commits[commit]?.parents ?? []).map((parent) =>
			listed.has(parent) ? order.indexOf(parent) - row : (commits[parent]?.name ?? ''),
		);
		if (written.length === 0) return 0;
		return written.length === 1 ? written[0] : written;
	});
	return {
		names: order.map((commit) => commits[commit]?.name ?? '').join(''),
		parents,
		times: order.map((commit, row) => timeOf(commit) - timeOf(order[row - 1] ?? -1)),
	};
}

function whole(model: Model, index: number): unknown {
	const state = model.states[index];
	if (state === undefined) return null;
	return {
		...factsOf(model, index),
		...rowsOf(model, reach(model, tipsOf(state))),
		kind: 'graph',
		more: false,
		refs: refsOf(model, state),
	};
}

/** What the backend answers for the state at `index` to a client that holds the one before it. */
function difference(model: Model, index: number): unknown {
	const [earlier, later] = [model.states[index - 1], model.states[index]];
	if (earlier === undefined || later === undefined) return null;
	const [before, after] = [refsOf(model, earlier), refsOf(model, later)];
	const said = new Set(before.map((ref) => JSON.stringify(ref)));
	const held = reach(model, tipsOf(earlier));
	const added = [...reach(model, tipsOf(later))].filter((commit) => !held.has(commit));
	return {
		...factsOf(model, index),
		...rowsOf(model, new Set(added)),
		base: `state-${index - 1}`,
		kind: 'changes',
		refs: after.filter((ref) => !said.has(JSON.stringify(ref))),
		removed: before
			.map(({ name }) => name)
			.filter((name) => after.every((ref) => ref.name !== name)),
	};
}

/** What a graph says of its commits, whatever the order of its rows. */
function saidBy({ commits, refs, state }: GitGraph) {
	const { count, nameLength, names, parents, parentStarts, times } = commits;
	const named = (row: number): string =>
		Array.from(names.subarray(row * nameLength, (row + 1) * nameLength), (byte) =>
			byte.toString(16).padStart(2, '0'),
		).join('');
	return {
		commits: Array.from({ length: count }, (_, row) => ({
			name: named(row),
			parents: Array.from(parents.subarray(parentStarts[row], parentStarts[row + 1]), named),
			time: times[row],
		})).sort((one, other) => (one.name < other.name ? -1 : 1)),
		refs: refs.map(({ commit, name }) => ({ commit, name })),
		state,
	};
}

/** What the state at `index` is, straight from the model. */
function truth(model: Model, index: number) {
	const state = model.states[index];
	if (state === undefined) return null;
	return {
		commits: [...reach(model, tipsOf(state))]
			.map((commit) => ({
				name: nameOf(model, commit),
				parents: (model.commits[commit]?.parents ?? []).map((parent) => nameOf(model, parent)),
				time: model.commits[commit]?.time,
			}))
			.sort((one, other) => (one.name < other.name ? -1 : 1)),
		refs: refsOf(model, state).map(({ commit, name }) => ({ commit, name })),
		state: `state-${index}`,
	};
}

/** The document of a repository with one commit, which has letters among its digits. */
const ONE_COMMIT = {
	head: { branch: 'refs/heads/main', commit: memoryCommitName('abcdef') },
	kind: 'graph',
	more: false,
	names: memoryCommitName('abcdef'),
	parents: [0],
	refs: [],
	refsTruncated: false,
	remotes: [],
	shallow: false,
	stashes: [],
	state: 'one',
	times: [1_766_400_000],
	visited: [],
};
const SHA256_REFERENCE = { commit: 'ab'.repeat(32), name: 'refs/tags/v1', time: 0 };

describe('the graph of a Server', () => {
	it('is the same read whole or joined from any earlier one and what differs from it', () => {
		fc.assert(
			fc.property(modelArbitrary, (model) => {
				const first = decode(whole(model, 0));
				if (first?.kind !== 'graph') throw new Error('The first graph was refused.');
				expect(saidBy(first)).toEqual(truth(model, 0));
				let held: GitGraph = first;
				for (let index = 1; index < model.states.length; index += 1) {
					const changes = decode(difference(model, index));
					if (changes?.kind !== 'changes') throw new Error('A difference was refused.');
					const joined = joinServerGitGraph(held, changes);
					if (joined === null) throw new Error('A difference did not fit.');
					expect(saidBy(joined)).toEqual(truth(model, index));
					held = joined;
				}
			}),
			{ numRuns: 400, seed: 2_026_12_22 },
		);
	});

	it('has no row for a parent past the bound, in a difference as in the whole graph', () => {
		const cut = decode({ ...ONE_COMMIT, more: true, parents: [null] });
		const changes = decode({
			...ONE_COMMIT,
			base: ONE_COMMIT.state,
			head: { branch: 'refs/heads/main', commit: memoryCommitName('later') },
			kind: 'changes',
			more: undefined,
			names: memoryCommitName('later'),
			parents: [[ONE_COMMIT.names, memoryCommitName('past the bound')]],
			removed: [],
			state: 'later',
		});
		if (cut?.kind !== 'graph' || changes?.kind !== 'changes') throw new Error('Refused.');
		expect([...cut.commits.parents]).toEqual([-1]);
		expect([...(joinServerGitGraph(cut, changes)?.commits.parents ?? [])]).toEqual([1, -1, -1]);
	});

	// The shared samples cover the shape of a document; these are what only a binding can see.
	it.each([
		['an uppercase digit', { names: ONE_COMMIT.names.toUpperCase() }],
		['a letter past the digits', { names: `g${ONE_COMMIT.names.slice(1)}` }],
		['a character past ASCII', { names: `\u{e9}${ONE_COMMIT.names.slice(1)}` }],
		['a reference by another hash than its commits', { refs: [SHA256_REFERENCE] }],
	])('refuses names with %s', (_, change) => {
		expect(decode(ONE_COMMIT)).not.toBeNull();
		expect(decode({ ...ONE_COMMIT, ...change })).toBeNull();
	});

	it('refuses content that is cut short or not UTF-8', () => {
		const content = encoder.encode(JSON.stringify({ ...ONE_COMMIT, remotes: [{ name: '?' }] }));
		expect(decodeServerGitGraph(content)).not.toBeNull();
		expect(decodeServerGitGraph(content.subarray(0, -1))).toBeNull();
		content[content.indexOf('?'.charCodeAt(0))] = 0xff;
		expect(decodeServerGitGraph(content)).toBeNull();
	});
});
