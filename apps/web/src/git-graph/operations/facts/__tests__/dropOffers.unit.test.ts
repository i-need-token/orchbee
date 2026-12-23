import { describe, expect, it } from 'vitest';

import { memoryCommitName, memoryGitGraph, type MemoryGitHistory } from '../../../../file-session';
import { readHistory } from '../../../model/shown-history';
import type { GraphDragged, GraphDropPlace } from '../../../types/graph-menu';
import { dropOffers, type DropOffer } from '../dropOffers';

/*
 * main (checked out)   m3 - m2 - m1 - base
 * topic                     t1 /
 * behind               m1
 */
const COMMITS: MemoryGitHistory['commits'] = [
	{ name: 'm3', parents: ['m2'] },
	{ name: 'm2', parents: ['m1'] },
	{ name: 't1', parents: ['m1'] },
	{ name: 'm1', parents: ['base'] },
	{ name: 'base' },
];
const MAIN = { commit: 'm3', name: 'refs/heads/main', upstream: 'refs/remotes/origin/main' };
const TOPIC = { commit: 't1', name: 'refs/heads/topic' };
const BEHIND = { commit: 'm1', name: 'refs/heads/behind' };
const REMOTE_MAIN = { commit: 'm2', name: 'refs/remotes/origin/main' };

const branch = ({ name }: { readonly name: string }) => ({ kind: 'reference', name }) as const;
const commit = (word: string) => ({ commit: memoryCommitName(word), kind: 'commit' }) as const;
const commits = (...words: readonly string[]) =>
	({ commits: words.map(memoryCommitName), kind: 'commits' }) as const;

function offersOf(
	dragged: GraphDragged,
	onto: GraphDropPlace,
	refs: MemoryGitHistory['refs'] = [MAIN, TOPIC, BEHIND, REMOTE_MAIN],
): readonly DropOffer[] {
	const history = readHistory(
		memoryGitGraph({
			commits: COMMITS,
			refs,
			remotes: [
				{ fetchUrl: 'https://example.invalid/w.git', head: null, name: 'origin', pushUrl: null },
			],
		}),
		'topological',
	);
	const opens = { links: false, worktrees: false };
	const ground = { away: false, history, live: true, opens, places: new Map(), summary: null };
	return dropOffers(ground, { dragged, onto });
}

/** The acts that can run at once, and those that wait for another branch to be checked out. */
function acts(...drop: Parameters<typeof offersOf>): Readonly<Record<'run' | 'wait', string[]>> {
	const offers = offersOf(...drop);
	const named = (kind: DropOffer['able']['kind']): string[] =>
		offers.filter(({ able }) => able.kind === kind).map(({ act }) => act);
	return { run: named('enabled'), wait: named('disabled') };
}

describe('a drop', () => {
	it('merges into the branch checked out and rebases that one alone, whichever was dragged', () => {
		expect(acts(branch(TOPIC), branch(MAIN))).toEqual({
			run: ['merge', 'compare'],
			wait: ['rebase'],
		});
		expect(acts(branch(MAIN), branch(TOPIC))).toEqual({
			run: ['rebase', 'compare'],
			wait: ['merge'],
		});
		expect(acts(commits('t1'), branch(MAIN)).run).toContain('pick');
		expect(acts(commits('m3'), branch(TOPIC)).wait).toEqual(['pick']);
	});

	it('moves a branch without asking only where it leaves no commit behind', () => {
		const moves = (...drop: Parameters<typeof offersOf>): readonly (readonly [string, boolean])[] =>
			offersOf(...drop)
				.filter(({ act }) => ['forward', 'move-branch', 'reset'].includes(act))
				.map(({ act, asks }) => [act, asks]);
		expect(moves(branch(BEHIND), branch(MAIN))).toEqual([['move-branch', false]]);
		expect(moves(branch(MAIN), branch(BEHIND))).toEqual([['move-branch', false]]);
		expect(moves(branch(TOPIC), commit('m2'))).toEqual([['move-branch', true]]);
		expect(moves(branch(MAIN), commit('m1'))).toEqual([['reset', true]]);
		// Two branches with commits of their own are joined; neither gives its own up for the other.
		expect(moves(branch(TOPIC), branch(MAIN))).toEqual([]);
	});

	it('leaves alone a branch that another working tree has checked out', () => {
		const elsewhere = { ...BEHIND, worktree: '/other' };
		const { run } = acts(branch(elsewhere), branch(MAIN), [MAIN, elsewhere]);
		expect(run).toEqual(['compare']);
	});

	it('pushes to the remote branch that a branch follows, and to no other', () => {
		expect(acts(branch(MAIN), branch(REMOTE_MAIN)).run).toContain('push');
		expect(acts(branch(REMOTE_MAIN), branch(MAIN)).run).toContain('pull');
		const toOther = acts(branch(TOPIC), branch(REMOTE_MAIN));
		expect([...toOther.run, ...toOther.wait]).not.toContain('push');
	});

	it('has nothing to offer where it would change nothing', () => {
		expect(offersOf(branch(MAIN), commit('m3'))).toEqual([]);
		expect(offersOf(commits('m3', 'm2'), branch(MAIN))).toEqual([]);
		expect(offersOf(commits('m3', 'm2'), commit('m1'))).toEqual([]);
	});
});
