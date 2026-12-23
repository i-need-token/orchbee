import { createOrchbeeIntl } from '@orchbee/i18n';
import { describe, expect, it, vi } from 'vitest';

import {
	MemoryFileSessionPort,
	memoryCommitName,
	memoryGitGraph,
	type FileWorkspaceSession,
	type MemoryGitHistory,
} from '../../../../file-session';
import { CommitSummaries } from '../../../model/CommitSummaries';
import { readHistory } from '../../../model/shown-history';
import { BranchCleanUp } from '../../facts/branch-clean-up';
import { GraphReads } from '../../GraphReads';
import type { GraphCheckRow } from '../../types/graph-dialog';
import { describeCleanUp, type CleanUpChoices } from '../clean-up-dialog';
import { graphWords } from '../graphWords';

const REPOSITORY = '/w';

/** What the files hold at each commit; `m2` merged what `squashed` did as a commit of its own. */
const FILES: Readonly<Record<string, Readonly<Record<string, number>>>> = {
	m1: {},
	m2: { changed: 1 },
	m3: { changed: 1, later: 1 },
	o1: { own: 1 },
	p1: { pushed: 1 },
	s1: { changed: 1 },
};
const COMMITS: MemoryGitHistory['commits'] = [
	{ name: 'm3', parents: ['m2'] },
	{ name: 'm2', parents: ['m1'] },
	...['o1', 'p1', 's1'].map((name) => ({ name, parents: ['m1'] })),
	{ name: 'm1' },
];
const MAIN = { commit: 'm3', name: 'refs/heads/main', worktree: REPOSITORY };

type Compare = FileWorkspaceSession['git']['compare'];

const compared: Compare = ({ from, to }) => {
	const filesOf = (commit: string | null): Readonly<Record<string, number>> =>
		Object.entries(FILES).find(([word]) => memoryCommitName(word) === commit)?.[1] ?? {};
	const [before, after] = [filesOf(from), filesOf(to)];
	const paths = Object.keys({ ...before, ...after }).filter((path) => before[path] !== after[path]);
	return Promise.resolve({
		kind: 'ok',
		value: paths.map((path) => ({
			deletions: 0,
			insertions: 1,
			original: null,
			path,
			type: 'modified',
		})),
	});
};

/** The dialog over branches at these commits, by the names they have here. */
function cleanUpOf(refs: MemoryGitHistory['refs'], compare: Compare = compared) {
	const history = readHistory(memoryGitGraph({ commits: COMMITS, refs }), 'topological');
	const port = new MemoryFileSessionPort({ answering: 'immediate' });
	port.setRoot('workspace-1', REPOSITORY);
	const git = { ...port.open('workspace-1').git, compare };
	const nothingRead = new CommitSummaries(
		() => new Promise(() => undefined),
		() => undefined,
	);
	const reads = new GraphReads(
		() => git,
		REPOSITORY,
		nothingRead,
		() => undefined,
	);
	const intl = createOrchbeeIntl('en-US');
	const cleanUp = new BranchCleanUp(history);
	let choices: CleanUpChoices = { picked: new Map() };
	const shown = () => {
		const content = describeCleanUp(
			{
				history,
				place: { repository: REPOSITORY, rules: null },
				reads,
				summary: null,
				words: graphWords(
					() => intl,
					() => null,
				),
			},
			cleanUp,
			new Map(),
			choices,
			(changed) => {
				choices = { ...choices, ...changed };
			},
		);
		const list = content?.blocks.find((block) => block.kind === 'checklist');
		if (content === null || list === undefined) throw new Error('There is nothing to clean up.');
		return { ...content, list };
	};
	const names = (which: (row: GraphCheckRow) => boolean): readonly string[] =>
		shown()
			.list.rows.filter(which)
			.map(({ label }) => label)
			.sort();
	return {
		check: (name: string): void => shown().list.onCheck([`refs/heads/${name}`], true),
		loses: (): boolean => shown().primary.destructive === true,
		names,
		settled: () => vi.waitFor(() => expect(names(({ busy }) => busy)).toEqual([])),
	};
}

// What is checked at first goes with one press, so it has to be what nobody misses.
describe('cleaning up branches', () => {
	it('checks a branch only where its commits or its content are in a main one', async () => {
		const { loses, names, settled } = cleanUpOf([
			MAIN,
			{ commit: 'm2', name: 'refs/heads/merged' },
			{ commit: 's1', name: 'refs/heads/squashed' },
			{ commit: 'o1', name: 'refs/heads/own' },
			{ commit: 'p1', name: 'refs/heads/pushed' },
			{ commit: 'p1', name: 'refs/remotes/origin/pushed' },
		]);
		expect(names(({ checked }) => checked)).toEqual(['merged']);
		await settled();
		expect(names(({ checked }) => checked)).toEqual(['merged', 'squashed']);
		expect(loses()).toBe(false);
	});

	it('takes a comparison that fails for work that is not merged', async () => {
		const { names, settled } = cleanUpOf(
			[MAIN, { commit: 's1', name: 'refs/heads/squashed' }],
			() => Promise.resolve({ error: { code: 'failed' }, kind: 'error' }),
		);
		await settled();
		expect(names(({ checked }) => checked)).toEqual([]);
	});

	it('leaves alone what finished work goes into and what is checked out', () => {
		const { names } = cleanUpOf([
			MAIN,
			{ commit: 'm2', name: 'refs/heads/develop' },
			{ commit: 'm2', name: 'refs/heads/elsewhere', worktree: '/other' },
			{ commit: 'm2', name: 'refs/heads/merged' },
		]);
		expect(names(({ disabled }) => !disabled)).toEqual(['merged']);
		expect(names(({ checked }) => checked)).toEqual(['merged']);
	});

	it('counts commits as lost once every branch that has them goes', async () => {
		const { check, loses, settled } = cleanUpOf([
			MAIN,
			{ commit: 'o1', name: 'refs/heads/one' },
			{ commit: 'o1', name: 'refs/heads/other' },
		]);
		await settled();
		check('one');
		expect(loses()).toBe(false);
		check('other');
		expect(loses()).toBe(true);
	});
});
