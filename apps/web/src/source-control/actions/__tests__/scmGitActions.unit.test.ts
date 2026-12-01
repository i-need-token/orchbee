import { describe, expect, it, vi } from 'vitest';

import { REPOSITORY, sourceControl } from './scm-git-fixture';

describe('Git commands that overlap', () => {
	it('turns away a second sync and a pull while a sync runs, which reaches Git once', async () => {
		const { commands, model, port, ran } = await sourceControl({
			answering: 'manual',
			pick: () => 'ok',
		});

		const first = commands.run(REPOSITORY, { kind: 'sync' }, 'button');
		// Whether the branch looks rebased is read first, then the sync waits for its answer.
		await vi.waitFor(() => expect(port.waiting).toBe(1));
		port.flush();
		await vi.waitFor(() => expect(port.waiting).toBe(1));
		const second = await commands.run(REPOSITORY, { kind: 'sync' }, 'button').completion;
		const pull = await commands.run(REPOSITORY, { kind: 'pull' }, 'menu').completion;
		port.flush();

		expect(await first.completion).toEqual({ kind: 'completed' });
		expect(second.kind).toBe('blocked');
		expect(pull.kind).toBe('blocked');
		expect(ran()).toEqual([{ op: 'sync', rebase: false, repository: REPOSITORY }]);
		expect(model.state.activity.size).toBe(0);
	});
});

describe('cancelling a Git command', () => {
	it('runs nothing when cancelled while its question is open', async () => {
		const { asked, commands, notifications, ran } = await sourceControl({ pick: () => 'hold' });

		const sync = commands.run(REPOSITORY, { kind: 'sync' }, 'button');
		await vi.waitFor(() => expect(asked).toHaveLength(1));
		sync.cancel();

		expect(await sync.completion).toEqual({ kind: 'cancelled' });
		expect(ran()).toEqual([]);
		expect(notifications.notify).not.toHaveBeenCalled();
	});

	it('fails without a card when cancelled while its change waits, and stops spinning', async () => {
		const { commands, model, notifications, port, ran } = await sourceControl({
			answering: 'manual',
		});

		const pull = commands.run(REPOSITORY, { kind: 'pull' }, 'menu');
		// The remotes, then whether the branch looks rebased are read before the pull waits.
		await vi.waitFor(() => expect(port.waiting).toBe(1));
		port.flush();
		await vi.waitFor(() => expect(port.waiting).toBe(1));
		port.flush();
		await vi.waitFor(() => expect(port.waiting).toBe(1));
		expect(model.state.activity.get(REPOSITORY)?.syncing).toBe(true);
		pull.cancel();

		expect(await pull.completion).toEqual({ failure: { code: 'cancelled' }, kind: 'failed' });
		expect(ran()).toEqual([]);
		expect(notifications.notify).not.toHaveBeenCalled();
		expect(model.state.activity.size).toBe(0);
	});
});

describe('committing', () => {
	it('commits the message, starts the next over, pushes as asked and forgets the command', async () => {
		const { commands, model, port, ran } = await sourceControl();
		const input = model.input(REPOSITORY);
		input.type('feat: x');
		port.git.setCommitTemplate(REPOSITORY, { message: 'Subject', template: 'Subject' });

		const result = await commands.run(REPOSITORY, { kind: 'commit', post: 'push' }, 'button')
			.completion;

		expect(result).toEqual({ kind: 'completed' });
		expect(ran()).toEqual([
			{
				all: 'none',
				allowEmpty: false,
				amend: false,
				message: { kind: 'text', text: 'feat: x' },
				noVerify: false,
				op: 'commit',
				repository: REPOSITORY,
				signoff: false,
			},
			{
				branch: null,
				force: 'none',
				op: 'push',
				remote: null,
				repository: REPOSITORY,
				setUpstream: false,
				tags: false,
			},
		]);
		expect(input.value).toBe('Subject');
		expect(input.remembered).toBeUndefined();
	});

	it('keeps the post-commit command and pushes nothing when the commit fails', async () => {
		const { commands, model, notifications, port, ran } = await sourceControl();
		port.git.handle(() => ({
			error: { code: 'git-failed', detail: 'error: boom' },
			kind: 'error',
		}));
		const input = model.input(REPOSITORY);
		input.type('feat: x');

		const result = await commands.run(REPOSITORY, { kind: 'commit', post: 'push' }, 'button')
			.completion;

		expect(result).toEqual({ failure: { code: 'git-failed' }, kind: 'failed' });
		expect(ran().map(({ op }) => op)).toEqual(['commit']);
		expect(input.value).toBe('feat: x');
		expect(input.remembered).toBe('push');
		expect(notifications.notify).toHaveBeenCalledOnce();
	});

	it('asks to stage every change when none is staged, and stops for good on Never', async () => {
		const { asked, commands, model, ran, settings } = await sourceControl({
			pick: (count) => (count === 1 ? 'never' : 'yes'),
			repository: { counts: { index: 0, merge: 0, untracked: 1, workingTree: 1 } },
		});
		model.input(REPOSITORY).type('feat: x');

		const never = await commands.run(REPOSITORY, { kind: 'commit' }, 'keyboard').completion;
		const yes = await commands.run(REPOSITORY, { kind: 'commit' }, 'keyboard').completion;

		expect(never).toEqual({ kind: 'cancelled' });
		expect(settings.set).toHaveBeenCalledWith('git.suggest_smart_commit', false);
		expect(yes).toEqual({ kind: 'completed' });
		expect(asked).toHaveLength(2);
		expect(ran()).toMatchObject([{ all: 'all', op: 'commit' }]);
	});

	it('asks about unsaved staged files, and stages what it saved of them before it commits', async () => {
		const staged = `${REPOSITORY}/staged.ts`;
		const { commands, model, questions, ran, unsavedFiles } = await sourceControl({
			ask: 0,
			unsaved: [staged, `${REPOSITORY}/other.ts`],
		});
		model.input(REPOSITORY).type('feat: x');

		const saved = await commands.run(REPOSITORY, { kind: 'commit' }, 'keyboard').completion;

		expect(saved).toEqual({ kind: 'completed' });
		expect(questions.ask.mock.calls[0]?.[0].message).toContain('staged.ts');
		expect(unsavedFiles.save.mock.calls[0]?.[1]).toEqual([staged]);
		expect(ran()).toMatchObject([
			{ op: 'stage', paths: [staged] },
			{ all: 'none', op: 'commit' },
		]);
	});

	it('commits every change, unasked, once it saved files while nothing was staged', async () => {
		const { asked, commands, model, ran } = await sourceControl({
			ask: 0,
			repository: { counts: { index: 0, merge: 0, untracked: 0, workingTree: 0 } },
			status: [],
			unsaved: [`${REPOSITORY}/file.ts`],
		});
		model.input(REPOSITORY).type('feat: x');

		const saved = await commands.run(REPOSITORY, { kind: 'commit' }, 'keyboard').completion;

		expect(saved).toEqual({ kind: 'completed' });
		expect(asked).toEqual([]);
		expect(ran()).toMatchObject([{ all: 'all', op: 'commit' }]);
	});

	it('commits nothing when its question about unsaved files is cancelled', async () => {
		const { commands, model, ran, unsavedFiles } = await sourceControl({
			unsaved: [`${REPOSITORY}/staged.ts`],
		});
		model.input(REPOSITORY).type('feat: x');

		const cancelled = await commands.run(REPOSITORY, { kind: 'commit' }, 'keyboard').completion;

		expect(cancelled).toEqual({ kind: 'cancelled' });
		expect(unsavedFiles.save).not.toHaveBeenCalled();
		expect(ran()).toEqual([]);
	});
});

describe('a branch that looks rebased', () => {
	it('is pulled into as answered, and without a question after Always Pull', async () => {
		const { commands, notifications, port, ran, told } = await sourceControl();
		port.git.setRebased(REPOSITORY);
		const pull = () => commands.run(REPOSITORY, { kind: 'pull' }, 'menu').completion;

		expect(await pull()).toEqual({ kind: 'cancelled' });
		expect(ran()).toEqual([]);
		notifications.notify.mockResolvedValueOnce({ index: 1, kind: 'chosen' });
		await pull();
		notifications.notify.mockResolvedValueOnce({ index: 0, kind: 'chosen' });
		await pull();
		await pull();

		expect(ran()).toHaveLength(3);
		expect(told()).toHaveLength(3);
	});

	it('is still pushed by a sync that is not to pull', async () => {
		const { commands, notifications, port, ran } = await sourceControl({ pick: () => 'ok' });
		port.git.setRebased(REPOSITORY);
		notifications.notify.mockResolvedValueOnce({ index: 2, kind: 'chosen' });

		await commands.run(REPOSITORY, { kind: 'sync' }, 'button').completion;

		expect(ran()).toMatchObject([{ branch: null, op: 'push', remote: null }]);
	});
});

describe('pushing a branch without upstream', () => {
	it('offers to publish it, and publishes without asking again after Don’t Ask Again', async () => {
		const { asked, commands, port, ran } = await sourceControl({
			pick: () => 'again',
			repository: { upstream: null },
		});
		port.git.handle((mutation) =>
			mutation.op === 'push' && mutation.remote === null
				? { error: { code: 'git-failed', gitErrorCode: 'no-upstream-branch' }, kind: 'error' }
				: { kind: 'ok', value: { kind: 'done' } },
		);

		await commands.run(REPOSITORY, { kind: 'push' }, 'menu').completion;
		await commands.run(REPOSITORY, { kind: 'push' }, 'menu').completion;

		const publish = {
			branch: 'main',
			force: 'none',
			op: 'push',
			remote: 'origin',
			repository: REPOSITORY,
			setUpstream: true,
			tags: false,
		};
		expect(ran()).toMatchObject([{ remote: null }, publish, { remote: null }, publish]);
		expect(asked).toHaveLength(1);
	});
});
