import { describe, expect, it } from 'vitest';

import { worktreeDestination } from '../worktreeDestination';

// The native Clients' own cases, so a Worktree this window places under an earlier Server's folder
// is the one the TUI and CLI place.
describe('worktreeDestination', () => {
	it('joins the configured root, the repository name and a bounded branch slug', () => {
		const slugs = [
			['worktree/brave-river', 'worktree-brave-river'],
			['issue/137 Worktree Spaces', 'issue-137-worktree-spaces'],
			['///', 'worktree'],
			['../A__B/', 'a-b'],
			['中文', 'worktree'],
		] as const;
		expect(
			slugs.map(([branch]) => [branch, worktreeDestination('/srv/trees', '/home/me/repo', branch)]),
		).toEqual(slugs.map(([branch, slug]) => [branch, `/srv/trees/repo/${slug}`]));
		expect(
			worktreeDestination(String.raw`C:\configured`, String.raw`D:\Projects\repo`, 'Feature/One'),
		).toBe(String.raw`C:\configured\repo\feature-one`);
		expect(worktreeDestination('C:/configured/', 'D:/Projects/repo/', 'x')).toBe(
			'C:/configured/repo\\x',
		);
		expect(worktreeDestination('/srv', '/', 'x')).toBe('/srv/repository/x');
	});
});
