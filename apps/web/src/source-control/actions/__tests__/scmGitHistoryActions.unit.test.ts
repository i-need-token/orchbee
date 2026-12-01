import { describe, expect, it, vi } from 'vitest';

import type { GitMutation, GitStash } from '../../../file-session';
import type { SourceControlWorktrees } from '../../types/source-control-ports';
import { gitRef, REPOSITORY, sourceControl } from './scm-git-fixture';

const DONE = { kind: 'ok', value: { kind: 'done' } } as const;

/** Fails the first change of this kind the way Git does, with an error code of its own. */
function failingOnce(op: GitMutation['op'], gitErrorCode: string, detail = '') {
	let failed = false;
	return (mutation: GitMutation) => {
		if (failed || mutation.op !== op) return DONE;
		failed = true;
		return { error: { code: 'git-failed', detail, gitErrorCode }, kind: 'error' } as const;
	};
}

/** Worktree flows that finish at once; a Workspace stands in each of the worktrees named. */
function worktreeFlows(...standing: readonly string[]) {
	return {
		create: vi.fn<SourceControlWorktrees['create']>(() => Promise.resolve({ kind: 'completed' })),
		open: vi.fn<SourceControlWorktrees['open']>(() => Promise.resolve({ kind: 'completed' })),
		removable: (path) => standing.includes(path),
		remove: vi.fn<SourceControlWorktrees['remove']>(() => Promise.resolve({ kind: 'completed' })),
	} satisfies SourceControlWorktrees;
}

const STASH: GitStash = {
	branch: 'main',
	commit: 'c'.repeat(40),
	commitTimeMs: 0,
	description: 'half done',
	index: 0,
	parents: ['a'.repeat(40)],
};

describe('checking out', () => {
	const refs = [
		gitRef('head', 'topic', { upstream: 'origin/topic' }),
		gitRef('remote-head', 'origin/topic'),
		gitRef('remote-head', 'origin/other'),
		gitRef('tag', 'v1'),
	];

	it('checks out the branch that tracks a remote branch, or creates one that does', async () => {
		const { commands, ran } = await sourceControl({
			pick: (asked) => (asked === 1 ? 'remote-head:origin/topic' : 'remote-head:origin/other'),
			refs,
		});

		await commands.run(REPOSITORY, { kind: 'checkout' }, 'button').completion;
		await commands.run(REPOSITORY, { kind: 'checkout' }, 'button').completion;

		expect(ran()).toMatchObject([
			{ op: 'checkout', revision: 'topic', track: false },
			{ op: 'checkout', revision: 'origin/other', track: true },
		]);
	});

	it('creates the branch typed into the picker without asking for its name again', async () => {
		const { asked, commands, ran } = await sourceControl({
			pick: () => ({ id: 'branch', text: 'my topic' }),
			refs,
		});

		await commands.run(REPOSITORY, { kind: 'checkout' }, 'button').completion;

		expect(asked).toHaveLength(1);
		expect(ran()).toMatchObject([{ checkout: true, name: 'my-topic', op: 'branch-create' }]);
	});

	it('asks about changes it would overwrite, and takes them along when told to migrate', async () => {
		const { commands, model, port, questions, ran } = await sourceControl({
			ask: 1,
			pick: (asked) => (asked === 1 ? 'tag:v1' : ''),
			refs,
		});
		port.git.setStashes(REPOSITORY, [STASH]);
		port.git.handle(failingOnce('checkout', 'dirty-work-tree'));

		const result = await commands.run(REPOSITORY, { kind: 'checkout' }, 'button').completion;

		expect(result).toEqual({ kind: 'completed' });
		expect(questions.ask).toHaveBeenCalledOnce();
		expect(ran()).toMatchObject([
			{ op: 'checkout', revision: 'v1' },
			{ op: 'stash-push', untracked: true },
			{ op: 'checkout', revision: 'v1' },
			{ commit: STASH.commit, op: 'stash-pop' },
		]);
		expect(model.state.activity.size).toBe(0);
	});

	it('checks out again after a forced checkout discarded the changes, and not when they stay', async () => {
		const { commands, discardAll, port, ran } = await sourceControl({
			ask: 2,
			pick: () => 'tag:v1',
			refs,
		});
		port.git.handle(() => ({
			error: { code: 'git-failed', gitErrorCode: 'dirty-work-tree' },
			kind: 'error',
		}));
		discardAll.mockResolvedValueOnce(false);

		const kept = await commands.run(REPOSITORY, { kind: 'checkout' }, 'button').completion;
		port.git.handle(failingOnce('checkout', 'dirty-work-tree'));
		const discarded = await commands.run(REPOSITORY, { kind: 'checkout' }, 'button').completion;

		expect(kept).toEqual({ kind: 'unchanged' });
		expect(discarded).toEqual({ kind: 'completed' });
		expect(ran()).toHaveLength(3);
	});

	it('offers to open the worktree that has the branch checked out', async () => {
		const worktrees = worktreeFlows();
		const { commands, port, questions, told } = await sourceControl({
			ask: 0,
			pick: () => 'head:topic',
			refs,
			worktrees,
		});
		port.git.handle(
			failingOnce(
				'checkout',
				'worktree-branch-already-used',
				"fatal: 'topic' is already used by worktree at '/w-worktrees/topic'",
			),
		);

		const result = await commands.run(REPOSITORY, { kind: 'checkout' }, 'button').completion;

		expect(result).toEqual({ kind: 'completed' });
		expect(questions.ask.mock.calls[0]?.[0]).toMatchObject({
			answers: ['Open Worktree in New Workspace'],
			message: 'Branch “topic” is already checked out in the worktree at “/w-worktrees/topic”.',
		});
		expect(worktrees.open.mock.calls[0]?.[0]).toMatchObject({
			path: '/w-worktrees/topic',
			repository: REPOSITORY,
		});
		expect(told()).toEqual([]);
	});
});

describe('worktrees', () => {
	const KINDS = ['create-worktree', 'open-worktree', 'delete-worktree'] as const;
	const linked = { commonDirectory: '/main/.git' };

	it.each([
		['a main working tree', {}, worktreeFlows(), ['enabled', 'hidden', 'hidden']],
		['a worktree', linked, worktreeFlows(), ['hidden', 'enabled', 'disabled']],
		['a Workspace’s worktree', linked, worktreeFlows(REPOSITORY), ['hidden', 'enabled', 'enabled']],
		['a machine without flows', linked, undefined, ['hidden', 'hidden', 'hidden']],
	] as const)('offers the commands of %s', async (_name, repository, worktrees, offered) => {
		const { commands } = await sourceControl({
			repository,
			...(worktrees === undefined ? {} : { worktrees }),
		});

		expect(KINDS.map((kind) => commands.availability(REPOSITORY, { kind }))).toEqual(offered);
	});
});

describe('changing branches', () => {
	it('refuses the name of a branch that exists', async () => {
		const { commands, ran, refused } = await sourceControl({
			pick: () => 'topic',
			refs: [gitRef('head', 'topic')],
		});

		const result = await commands.run(REPOSITORY, { kind: 'branch' }, 'menu').completion;

		expect(result).toEqual({ kind: 'cancelled' });
		expect(refused).toEqual(['Branch “topic” already exists']);
		expect(ran()).toEqual([]);
	});

	it('deletes a branch that is not fully merged only after its question', async () => {
		const { commands, port, questions, ran, rows } = await sourceControl({
			ask: 0,
			pick: () => 'head:topic',
			refs: [gitRef('head', 'main'), gitRef('head', 'topic')],
		});
		port.git.handle(failingOnce('branch-delete', 'branch-not-fully-merged'));

		await commands.run(REPOSITORY, { kind: 'delete-branch' }, 'menu').completion;

		// The current branch is not offered.
		expect(rows).toEqual([['topic']]);
		expect(questions.ask).toHaveBeenCalledOnce();
		expect(ran()).toMatchObject([
			{ force: false, name: 'topic', op: 'branch-delete' },
			{ force: true, name: 'topic', op: 'branch-delete' },
		]);
	});

	it('deletes a remote branch at the remote whose name it starts with', async () => {
		const nested = { fetchUrl: 'x', name: 'origin/fork', pushUrl: 'x' };
		const { commands, ran } = await sourceControl({
			pick: () => 'remote-head:origin/fork/topic',
			refs: [gitRef('remote-head', 'origin/fork/topic')],
			remotes: [{ fetchUrl: 'x', name: 'origin', pushUrl: 'x' }, nested],
		});

		await commands.run(REPOSITORY, { kind: 'delete-remote-branch' }, 'menu').completion;

		expect(ran()).toMatchObject([
			{ name: 'topic', op: 'branch-delete-remote', remote: 'origin/fork' },
		]);
	});

	it('gives the input an undone commit’s message, and asks before undoing a merge', async () => {
		const commit = (parents: readonly string[]) => ({
			authorEmail: '',
			authorName: '',
			authorTimeMs: 0,
			commit: 'd'.repeat(40),
			commitTimeMs: 0,
			message: 'feat: undone\n\nWhy',
			messageCut: false,
			parents,
			path: null,
			refs: [],
			statistics: null,
		});
		const { commands, model, port, questions, ran } = await sourceControl();
		port.git.setLog(REPOSITORY, [commit(['a', 'b'])]);

		const merge = await commands.run(REPOSITORY, { kind: 'undo-commit' }, 'menu').completion;
		port.git.setLog(REPOSITORY, [commit(['a'])]);
		const plain = await commands.run(REPOSITORY, { kind: 'undo-commit' }, 'menu').completion;

		expect(merge).toEqual({ kind: 'cancelled' });
		expect(questions.ask).toHaveBeenCalledOnce();
		expect(plain).toEqual({ kind: 'completed' });
		expect(ran()).toMatchObject([{ commit: 'd'.repeat(40), op: 'undo-commit' }]);
		expect(model.input(REPOSITORY).value).toBe('feat: undone\n\nWhy');
	});
});

describe('stashing', () => {
	it('says so when there is nothing to stash', async () => {
		const { asked, commands, ran, told } = await sourceControl({
			repository: { counts: { index: 0, merge: 0, untracked: 0, workingTree: 0 } },
		});

		await commands.run(REPOSITORY, { kind: 'stash' }, 'menu').completion;
		await commands.run(REPOSITORY, { kind: 'stash-staged' }, 'menu').completion;

		expect(told()).toEqual([
			'There are no changes to stash.',
			'There are no staged changes to stash.',
		]);
		expect(asked).toEqual([]);
		expect(ran()).toEqual([]);
	});

	it('asks about unsaved files, only staged ones while something is staged, and saves them', async () => {
		const staged = `${REPOSITORY}/staged.ts`;
		const { commands, questions, ran, unsavedFiles } = await sourceControl({
			ask: 0,
			pick: () => '',
			unsaved: [staged, `${REPOSITORY}/other.ts`],
		});

		const result = await commands.run(REPOSITORY, { kind: 'stash' }, 'menu').completion;

		expect(result).toEqual({ kind: 'completed' });
		expect(questions.ask.mock.calls[0]?.[0].message).toContain('staged.ts');
		expect(unsavedFiles.save.mock.calls[0]?.[1]).toEqual([staged]);
		expect(ran()).toMatchObject([{ message: undefined, op: 'stash-push', staged: false }]);
	});

	it('drops the picked stash after its question, and every stash after one that counts them', async () => {
		const other = { ...STASH, commit: 'e'.repeat(40), index: 1 };
		const { commands, port, questions, ran } = await sourceControl({
			ask: 0,
			pick: () => other.commit,
		});
		port.git.setStashes(REPOSITORY, [STASH, other]);

		await commands.run(REPOSITORY, { kind: 'stash-drop' }, 'menu').completion;
		await commands.run(REPOSITORY, { kind: 'stash-drop-all' }, 'menu').completion;

		expect(questions.ask).toHaveBeenCalledTimes(2);
		expect(questions.ask.mock.calls[1]?.[0].message).toContain('There are 2 stashes');
		expect(ran()).toMatchObject([
			{ commit: other.commit, index: 1, op: 'stash-drop' },
			{ op: 'stash-clear' },
		]);
	});

	it('ends a pick of stashes, told, when they cannot be read', async () => {
		const { commands, port, ran, told } = await sourceControl({ pick: () => STASH.commit });
		port.disconnect();

		const result = await commands.run(REPOSITORY, { kind: 'stash-pop' }, 'menu').completion;

		expect(result).toEqual({ failure: { code: 'remote-disconnected' }, kind: 'failed' });
		expect(told()).toHaveLength(1);
		expect(ran()).toEqual([]);
	});
});

describe('changing remotes', () => {
	it('offers to add a remote when a push has none, and fetches from the one added', async () => {
		const { asked, commands, notifications, ran } = await sourceControl({
			pick: (count) =>
				count === 1 ? { id: 'url', text: 'https://example.invalid/new.git' } : 'up',
			remotes: [],
		});
		notifications.notify.mockResolvedValueOnce({ index: 0, kind: 'chosen' });

		await commands.run(REPOSITORY, { kind: 'push' }, 'menu').completion;
		await expect.poll(() => ran()).toHaveLength(2);

		expect(asked).toEqual(['Provide repository URL', 'Remote name']);
		expect(ran()).toMatchObject([
			{ name: 'up', op: 'remote-add', url: 'https://example.invalid/new.git' },
			{ op: 'fetch', remote: { kind: 'named', name: 'up' } },
		]);
	});

	it('deletes a tag at the remote that has it', async () => {
		const { commands, port, ran } = await sourceControl({ pick: () => 'v1' });
		port.git.setRemoteTags(REPOSITORY, 'origin', [{ commit: 'f'.repeat(40), name: 'v1' }]);

		await commands.run(REPOSITORY, { kind: 'delete-remote-tag' }, 'menu').completion;

		expect(ran()).toMatchObject([{ name: 'v1', op: 'tag-delete-remote', remote: 'origin' }]);
	});
});

describe('a machine without files-history', () => {
	it('offers no command that needs it', async () => {
		const { commands } = await sourceControl({ capabilities: ['files'] });

		expect(commands.availability(REPOSITORY, { kind: 'stash' })).toBe('hidden');
		expect(commands.availability(REPOSITORY, { kind: 'checkout' })).toBe('hidden');
		expect(commands.availability(REPOSITORY, { kind: 'push' })).toBe('enabled');
	});
});
