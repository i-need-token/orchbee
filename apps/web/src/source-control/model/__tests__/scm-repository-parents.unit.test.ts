import { describe, expect, it } from 'vitest';

import type { GitRepositorySummary } from '../../../file-session';
import { scmRepositoryKind, scmRepositoryParents } from '../scm-repository-parents';

const RULES = { caseSensitive: true, os: 'linux', separator: '/' } as const;

function listed(
	repository: string,
	facts: {
		readonly commonDirectory?: string;
		readonly submodules?: readonly string[];
	} = {},
): GitRepositorySummary {
	const paths = facts.submodules ?? [];
	return {
		busy: null,
		commonDirectory: facts.commonDirectory ?? null,
		counts: { index: 0, merge: 0, untracked: 0, workingTree: 0 },
		head: { branch: 'main', commit: null, detached: false, unborn: false },
		kind: 'nested',
		operation: 'none',
		repository,
		revision: 1,
		stale: false,
		submodules: paths.length === 0 ? null : { count: paths.length, paths },
		truncated: false,
		upstream: null,
		warm: true,
	};
}

function parents(...repositories: readonly GitRepositorySummary[]): Record<string, string> {
	return Object.fromEntries(scmRepositoryParents(repositories, RULES));
}

describe('the repositories others are shown under', () => {
	it('nests submodules and linked worktrees, and leaves the rest at the top', () => {
		const main = listed('/w/main', { submodules: ['/w/main/lib', '/w/main/away'] });
		const lib = listed('/w/main/lib', { submodules: ['/w/main/lib/deep'] });
		const deep = listed('/w/main/lib/deep');
		const nested = listed('/w/main/nested');
		const worktree = listed('/w/topic', { commonDirectory: '/w/main/.git' });
		const all = [main, lib, deep, nested, worktree];
		expect(parents(...all)).toEqual({
			'/w/main/lib': '/w/main',
			'/w/main/lib/deep': '/w/main/lib',
			'/w/topic': '/w/main',
		});
		expect(all.map((each) => scmRepositoryKind(each, all, RULES))).toEqual([
			'repository',
			'submodule',
			'submodule',
			'repository',
			'worktree',
		]);
	});

	it('leaves one whose own is not listed at the top, or under the repository that holds it', () => {
		const worktree = listed('/w/topic', { commonDirectory: '/away/main/.git' });
		expect(parents(listed('/w/main'), worktree)).toEqual({});
		const ofSubmodule = listed('/w/topic', { commonDirectory: '/w/main/.git/modules/lib' });
		expect(parents(listed('/w/main'), ofSubmodule)).toEqual({ '/w/topic': '/w/main' });
	});

	it('shows none under itself', () => {
		const one = listed('/w/one', { submodules: ['/w/two'] });
		const two = listed('/w/two', { submodules: ['/w/one'] });
		expect(parents(one, two)).toEqual({ '/w/one': '/w/two' });
	});
});
