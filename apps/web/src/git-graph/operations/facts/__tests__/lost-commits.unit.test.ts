import { describe, expect, it } from 'vitest';

import { memoryCommitName, memoryGitGraph, type MemoryGitHistory } from '../../../../file-session';
import { readHistory, type ReadHistory } from '../../../model/shown-history';
import { commitsLeftBehind, commitsOnlyOn, commitsTakenFrom } from '../commits-left-behind';
import {
	commitPoint,
	headPoint,
	referencePoint,
	type GraphHead,
	type GraphPoint,
	type NamedPoint,
} from '../graph-points';
import { localHolders } from '../localHolders';
import { sharedCommits } from '../push-state';
import { rewriteRange } from '../rewriteRange';

/*
 * main   m3 - m2 - m1 - base - root
 * topic       t2 - t1 /
 */
const COMMITS: MemoryGitHistory['commits'] = [
	{ name: 'm3', parents: ['m2'] },
	{ name: 'm2', parents: ['m1'] },
	{ name: 't2', parents: ['t1'] },
	{ name: 't1', parents: ['m1'] },
	{ name: 'm1', parents: ['base'] },
	{ name: 'base', parents: ['root'] },
	{ name: 'root' },
];
const MAIN = { commit: 'm3', name: 'refs/heads/main' };
const TOPIC = { commit: 't2', name: 'refs/heads/topic' };

function read(history: Partial<MemoryGitHistory>): ReadHistory {
	return readHistory(
		memoryGitGraph({
			commits: COMMITS,
			refs: [MAIN, TOPIC],
			remotes: [
				{ fetchUrl: 'https://example.invalid/w.git', head: null, name: 'origin', pushUrl: null },
			],
			...history,
		}),
		'topological',
	);
}

function names(...words: readonly string[]): readonly string[] {
	return words.map(memoryCommitName);
}

function at(history: ReadHistory, word: string): GraphPoint {
	const point = commitPoint(history, memoryCommitName(word));
	if (point === null) throw new Error(`The history has no ${word}.`);
	return point;
}

function named(history: ReadHistory, name: string): NamedPoint {
	const point = referencePoint(history, name);
	if (point === null) throw new Error(`The history has no ${name}.`);
	return point;
}

function headOf(history: ReadHistory): GraphHead {
	const head = headPoint(history);
	if (head === null) throw new Error('The history is on no branch.');
	return head;
}

// Each of these decides whether a dialog warns: too few names lose work, too many teach to ignore it.
describe('commits that a change of a branch loses', () => {
	it('are those that no other branch, tag or remote branch leads to', () => {
		const alone = read({});
		expect(commitsLeftBehind(alone, headOf(alone), at(alone, 'm1'))).toEqual({
			commits: names('m3', 'm2'),
			keeper: null,
			lost: names('m3', 'm2'),
		});

		const partly = read({ refs: [MAIN, { commit: 'm2', name: 'refs/tags/v1' }] });
		expect(commitsLeftBehind(partly, headOf(partly), at(partly, 'm1'))).toMatchObject({
			commits: names('m3', 'm2'),
			lost: names('m3'),
		});

		const pushed = read({ refs: [MAIN, { commit: 'm3', name: 'refs/remotes/origin/main' }] });
		const kept = commitsLeftBehind(pushed, headOf(pushed), at(pushed, 'm1'));
		expect(kept.lost).toEqual([]);
		expect(kept.keeper?.short).toBe('origin/main');
	});

	it('leave out what the branch still has at its new place', () => {
		const history = read({});
		const { commits } = commitsLeftBehind(history, headOf(history), at(history, 't2'));
		expect(commits).toEqual(names('m3', 'm2'));
	});

	it('are the removed ones alone when commits are taken out of it', () => {
		const history = read({ refs: [MAIN, { commit: 'm2', name: 'refs/remotes/origin/main' }] });
		const { reference } = headOf(history);
		const taken = [at(history, 'm3').row, at(history, 'm2').row];
		expect(commitsTakenFrom(history, reference, taken).lost).toEqual(names('m3'));
	});
});

describe('commits that deleting a branch loses', () => {
	it('grow by those that only its remote branch has once that goes too', () => {
		const remote = { commit: 't1', name: 'refs/remotes/origin/topic' };
		const history = read({ refs: [MAIN, TOPIC, remote] });
		const branch = named(history, TOPIC.name);
		const upstream = named(history, remote.name);
		expect(commitsOnlyOn(history, branch, [branch.reference])).toEqual({
			commits: names('t2'),
			kind: 'only',
		});
		expect(commitsOnlyOn(history, branch, [branch.reference, upstream.reference])).toEqual({
			commits: names('t2', 't1'),
			kind: 'only',
		});
	});

	it('are none where another branch has all of them', () => {
		const history = read({ refs: [MAIN, { commit: 'm2', name: TOPIC.name }] });
		const branch = named(history, TOPIC.name);
		const commits = commitsOnlyOn(history, branch, [branch.reference]);
		expect(commits.kind === 'kept' && commits.by?.short).toBe('main');
	});

	it('are not kept by a commit that is only checked out', () => {
		const history = read({ head: 't2' });
		const branch = named(history, TOPIC.name);
		expect(commitsOnlyOn(history, branch, [branch.reference])).toMatchObject({
			commits: names('t2', 't1'),
		});
	});
});

describe('changing older commits', () => {
	it('makes again every commit from the end of the branch down to the oldest chosen', () => {
		const history = read({});
		expect(rewriteRange(history, headOf(history), names('m1', 'm2'))).toMatchObject({
			base: memoryCommitName('base'),
			commits: names('m3', 'm2', 'm1'),
		});
		expect(rewriteRange(history, headOf(history), names('root'))).toMatchObject({ base: null });
	});

	it('is refused where it would flatten a merge, reach another branch, or guess at what is not read', () => {
		const plain = read({});
		const merged = read({
			commits: [{ name: 'merge', parents: ['m3', 't2'] }, ...COMMITS],
			refs: [{ commit: 'merge', name: MAIN.name }],
		});
		const cut = read({ commits: COMMITS.slice(0, -1), more: true });
		const shallow = read({ shallow: true });
		const reasonOf = (history: ReadHistory, chosen: string): string => {
			const range = rewriteRange(history, headOf(history), names(chosen));
			return range.kind === 'refused' ? range.reason : 'allowed';
		};
		expect({
			below: reasonOf(merged, 'm3'),
			itself: reasonOf(merged, 'merge'),
			other: reasonOf(plain, 't1'),
			shallow: reasonOf(shallow, 'root'),
			unread: reasonOf(cut, 'base'),
		}).toEqual({
			below: 'merge',
			itself: 'merge',
			other: 'elsewhere',
			shallow: 'unread',
			unread: 'unread',
		});
	});

	it('warns of the commits that any branch of a remote has, and of a force push where it is its own', () => {
		const review = { commit: 'm2', name: 'refs/remotes/origin/review' };
		const other = read({ refs: [MAIN, review] });
		const { reference } = headOf(other);
		expect(sharedCommits(other, reference, names('m3', 'm2', 'm1'))).toEqual({
			count: 2,
			pushed: false,
			remote: 'origin',
		});
		expect(sharedCommits(other, reference, names('m3'))).toBeNull();

		const own = read({ refs: [{ ...MAIN, upstream: review.name }, review] });
		expect(sharedCommits(own, headOf(own).reference, names('m3', 'm2'))).toMatchObject({
			pushed: true,
		});
	});

	it('warns of the other branches here that keep the commits as they were', () => {
		const history = read({ refs: [MAIN, TOPIC, { commit: 'base', name: 'refs/heads/old' }] });
		const { reference } = headOf(history);
		expect(localHolders(history, reference, names('m3', 'm2', 'm1'))).toMatchObject({
			all: false,
			branches: [{ short: 'topic' }],
		});
		expect(localHolders(history, reference, names('m3', 'm2'))).toBeNull();
	});
});
