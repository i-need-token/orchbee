import {
	ActionRuntime,
	createTypedActionRuntime,
	defineAction,
	type ActionConfirmation,
	type ActionScope,
} from '@orchbee/actions';
import { createOrchbeeIntl, fileExplorerMessages, sourceControlMessages } from '@orchbee/i18n';
import { describe, expect, it, vi } from 'vitest';

import {
	FILE_OVERLAY_ACTION_IDS,
	fileOverlayOpenInput,
	type FileOverlayActionCatalog,
} from '../../../file-overlay';
import {
	MemoryFileSessionPort,
	type GitMutation,
	type GitStatusEntry,
	type GitSummary,
} from '../../../file-session';
import { ScmClosedRepositories } from '../../model/ScmClosedRepositories';
import { ScmCommitInputs } from '../../model/ScmCommitInputs';
import { SourceControlModel } from '../../model/SourceControlModel';
import type { ScmChangeTarget, ScmRowTarget } from '../../model/scm-row-target';
import type { SourceControlNotifications } from '../../types/source-control-ports';
import { SCM_VIEW_CATEGORY } from '../scm-action-categories';
import { scmRowActions } from '../scmRowActions';

/** How a test answers the questions the Actions ask. */
type Presenter = Parameters<ActionRuntime['registerConfirmationPresenter']>[1];

const WORKSPACE = 'workspace-1';
const REPOSITORY = '/w';

function summary(revision: number, commonDirectory: string | null = null): GitSummary {
	return {
		candidates: [],
		git: { state: 'ok', version: '2.47.1' },
		repositories: [
			{
				busy: null,
				commonDirectory,
				counts: { index: 0, merge: 0, untracked: 1, workingTree: 1 },
				head: { branch: 'main', commit: 'a'.repeat(40), detached: false, unborn: false },
				kind: 'root',
				operation: 'none',
				repository: REPOSITORY,
				revision,
				stale: false,
				submodules: null,
				truncated: false,
				upstream: null,
				warm: true,
			},
		],
		repositoriesTruncated: false,
		unsafe: [],
	};
}

function entry(name: string, x: string, y: string): GitStatusEntry {
	return { original: null, path: `${REPOSITORY}/${name}`, submodule: false, x, y };
}

const MODIFIED = entry('a.ts', '.', 'M');
const UNTRACKED = entry('new.ts', '?', '?');

/** Both files' rows in Changes, as a selection of the two names them. */
const BOTH: ScmRowTarget = {
	changes: [
		{ group: 'workingTree', path: MODIFIED.path, repository: REPOSITORY },
		{ group: 'workingTree', path: UNTRACKED.path, repository: REPOSITORY },
	],
	kind: 'changes',
};

/**
 * Source Control over a repository with a modified and an untracked file, asking `answer`; a
 * `manual` machine holds its answers until the test flushes them.
 */
async function sourceControl(answer: Presenter, answering: 'immediate' | 'manual' = 'immediate') {
	const port = new MemoryFileSessionPort({ answering });
	port.makeDirectory(REPOSITORY);
	port.setRoot(WORKSPACE, REPOSITORY);
	port.git.setStatus(REPOSITORY, 1, [MODIFIED, UNTRACKED]);
	port.git.setSummary(WORKSPACE, summary(1));
	const session = port.open(WORKSPACE);
	const model = new SourceControlModel({
		closed: new ScmClosedRepositories(undefined),
		compareNames: (one, other) => one.localeCompare(other),
		memory: {
			changes: null,
			discovered: [],
			inputs: new ScmCommitInputs(undefined, WORKSPACE),
		},
		session,
		settings: undefined,
		statusText: (status) => status,
		storage: undefined,
	});
	model.wake();
	await vi.waitFor(() => {
		port.flush();
		expect(model.state.repositories[0]?.groups?.workingTree).toHaveLength(2);
	});
	const runtime = new ActionRuntime();
	const workbench = runtime.createScope('workbench');
	const scope = runtime.createScope('source-control', workbench);
	runtime.registerConfirmationPresenter(scope, answer);
	const notifications = {
		notify: vi.fn<SourceControlNotifications['notify']>(() =>
			Promise.resolve({ kind: 'dismissed' }),
		),
		showChanges: () => undefined,
		showGitOutput: () => undefined,
	};
	const actions = scmRowActions(runtime, scope);
	const questions = { ask: () => Promise.resolve(null) };
	actions.register({
		gitSessions: { each: () => () => undefined, keep: () => () => undefined },
		intl: createOrchbeeIntl('en-US'),
		localFileHost: null,
		model,
		notifications,
		questions,
		revealInExplorer: () => undefined,
		session,
		terminals: {
			insertPaths: () => Promise.resolve({ kind: 'completed' }),
			insertPathsAvailability: () => ({ kind: 'hidden' }),
			insertPathsTitle: () => fileExplorerMessages.insertPaths,
			openTab: () => Promise.resolve({ kind: 'completed' }),
		},
		textFiles: { appendLines: () => Promise.resolve({ kind: 'ok', value: true }) },
	});
	const ran = (): readonly GitMutation[] => port.git.runs().map(({ mutation }) => mutation);
	return { commands: actions.commands, notifications, port, ran, runtime, workbench };
}

describe('discarding changes from a row', () => {
	it('asks once, moves untracked files to the trash, then restores tracked ones', async () => {
		const asked: ActionConfirmation[] = [];
		const { commands, ran } = await sourceControl((question) => {
			asked.push(question);
			return true;
		});

		const result = await commands.run('clean', BOTH, 'context-menu')?.completion;

		expect(result).toEqual({ kind: 'completed' });
		expect(asked.map(({ title }) => title.id)).toEqual([
			sourceControlMessages.deleteUntrackedTitle.id,
		]);
		expect(ran()).toEqual([
			{ mode: 'trash', op: 'clean', paths: [UNTRACKED.path], repository: REPOSITORY },
			{ op: 'discard', paths: [MODIFIED.path], repository: REPOSITORY },
		]);
	});

	it('offers to delete permanently only the files the trash refused, after its own question', async () => {
		const asked: ActionConfirmation[] = [];
		const { commands, port, ran } = await sourceControl((question) => {
			asked.push(question);
			return true;
		});
		port.git.handle((mutation) => {
			if (mutation.op !== 'clean') return { kind: 'ok', value: { kind: 'done' } };
			const refused = mutation.mode === 'trash';
			return {
				kind: 'ok',
				value: {
					items: mutation.paths.map((path) => ({
						error: refused ? { code: 'trash-unavailable' } : null,
						path,
					})),
					kind: 'cleaned',
				},
			};
		});

		await commands.run('clean', BOTH, 'context-menu')?.completion;
		await vi.waitFor(() => expect(ran()).toHaveLength(3));

		expect(asked.map(({ title }) => title.id)).toEqual([
			sourceControlMessages.deleteUntrackedTitle.id,
			sourceControlMessages.permanentTitle.id,
		]);
		expect(asked[1]?.confirmLabel.values).toEqual({ count: 1 });
		expect(ran()[2]).toEqual({
			mode: 'permanent',
			op: 'clean',
			paths: [UNTRACKED.path],
			repository: REPOSITORY,
		});
	});

	it('withdraws the question when the changes it names move on, and runs nothing', async () => {
		let questions = 0;
		const { commands, port, ran } = await sourceControl(
			(_question, _invocation, signal) =>
				new Promise((resolve) => {
					questions += 1;
					signal.addEventListener('abort', () => resolve(false), { once: true });
				}),
		);

		const execution = commands.run('clean', BOTH, 'context-menu');
		await vi.waitFor(() => expect(questions).toBe(1));
		// An Agent stages the new file while the question shows.
		port.git.setStatus(REPOSITORY, 2, [MODIFIED, entry('new.ts', 'A', '.')]);
		port.git.setSummary(WORKSPACE, summary(2));

		expect(await execution?.completion).toEqual({ kind: 'cancelled' });
		expect(ran()).toEqual([]);
	});

	it('settles a change the person cancels on its way to Git as failed, without an error card', async () => {
		const { commands, notifications, port, ran } = await sourceControl(() => true, 'manual');
		const modified: ScmRowTarget = {
			changes: [{ group: 'workingTree', path: MODIFIED.path, repository: REPOSITORY }],
			kind: 'changes',
		};

		const execution = commands.run('stage', modified, 'button');
		await vi.waitFor(() => expect(port.waiting).toBe(1));
		execution?.cancel();

		expect(await execution?.completion).toEqual({ failure: { code: 'cancelled' }, kind: 'failed' });
		expect(notifications.notify).not.toHaveBeenCalled();
		expect(ran()).toEqual([]);
	});
});

/** Opens the overlay's tabs into a list, as its Action would into tabs. */
function openedTabs(runtime: ActionRuntime, workbench: ActionScope): readonly unknown[] {
	const opened: unknown[] = [];
	createTypedActionRuntime<FileOverlayActionCatalog>(runtime).register(
		workbench,
		defineAction({
			category: SCM_VIEW_CATEGORY,
			execution: { concurrency: 'parallel', concurrencyKey: () => 'open', mode: 'foreground' },
			getAvailability: () => ({ kind: 'enabled' }),
			handler: {
				execute: (_context, input) => {
					opened.push(input);
					return { kind: 'completed' };
				},
			},
			id: FILE_OVERLAY_ACTION_IDS.openFile,
			input: fileOverlayOpenInput,
			title: sourceControlMessages.openFile,
		}),
	);
	return opened;
}

describe('opening files from rows', () => {
	it('compares a worktree’s change with the main checkout’s file, or opens it alone without one', async () => {
		const { commands, port, runtime, workbench } = await sourceControl(() => true);
		const opened = openedTabs(runtime, workbench);
		port.makeDirectory('/main');
		port.writeFile('/main/a.ts', '');
		port.git.setSummary(WORKSPACE, summary(1, '/main/.git'));
		const file = (path: string) => ({ key: path, path });
		const compare = (path: string) => {
			const change = { group: 'workingTree', path, repository: REPOSITORY } as const;
			const target: ScmRowTarget = { changes: [change], kind: 'changes' };
			return commands.run('compare-with-workspace', target, 'context-menu')?.completion;
		};

		expect(await compare(MODIFIED.path)).toEqual({ kind: 'completed' });
		expect(await compare(UNTRACKED.path)).toEqual({ kind: 'completed' });

		expect(opened).toMatchObject([
			{
				change: {
					left: { kind: 'file', resource: file('/main/a.ts') },
					right: { kind: 'file', resource: file(MODIFIED.path) },
					title: 'a.ts (Working Tree)',
				},
			},
			{ resource: file(UNTRACKED.path) },
		]);
		expect(port.grants()).toHaveLength(1);
	});

	it('opens the files VS Code opens through the file overlay, and leaves deleted files', async () => {
		const { commands, port, runtime, workbench } = await sourceControl(() => true);
		const opened = openedTabs(runtime, workbench);
		const gone = entry('gone.ts', '.', 'D');
		port.git.setStatus(REPOSITORY, 2, [MODIFIED, UNTRACKED, gone]);
		port.git.setSummary(WORKSPACE, summary(2));
		const change = (path: string): ScmChangeTarget => ({
			group: 'workingTree',
			path,
			repository: REPOSITORY,
		});
		// A row opens its file in the session its view shows, here the Workspace's own.
		const file = (path: string, focus: boolean, preview: boolean) => ({
			focus,
			preview,
			resource: { key: path, path },
			terminal: null,
			workspaceId: WORKSPACE,
		});
		await vi.waitFor(() =>
			expect(commands.resolve('open-file', BOTH, 'context-menu')).not.toBeNull(),
		);

		const target: ScmRowTarget = { changes: [...BOTH.changes, change(gone.path)], kind: 'changes' };
		await commands.run('open-file', target, 'context-menu')?.completion;
		const clicked = commands.open(
			change(UNTRACKED.path),
			{ focus: true, preview: true },
			'pointer',
		);

		expect(await clicked?.completion).toEqual({ kind: 'completed' });
		expect(opened).toEqual([
			file(MODIFIED.path, false, false),
			file(UNTRACKED.path, false, false),
			file(UNTRACKED.path, true, true),
		]);
	});
});
