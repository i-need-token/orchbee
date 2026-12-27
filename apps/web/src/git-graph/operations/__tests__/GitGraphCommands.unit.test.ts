import { ActionRuntime } from '@orchbee/actions';
import { createOrchbeeIntl } from '@orchbee/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';

import {
	MemoryFileSessionPort,
	memoryCommitName,
	type GitMutation,
	type GitSummary,
	type MemoryGitHistory,
} from '../../../file-session';
import type { SourceControlNotifications } from '../../../source-control';
import { DEFAULT_GRAPH_COLUMNS } from '../../model/graph-columns';
import { DEFAULT_GRAPH_PANES } from '../../model/graph-panes';
import { DEFAULT_GRAPH_VIEW_OPTIONS } from '../../model/graph-view-options';
import { GitGraphModel } from '../../model/GitGraphModel';
import type { GitGraphHost } from '../../types/git-graph-host';
import type { GraphMenuItem, GraphMenuTarget } from '../../types/graph-menu';
import { GitGraphCommands } from '../GitGraphCommands';
import type { GraphDialog } from '../types/graph-dialog';

const REPOSITORY = '/w';
const WORKSPACE = 'workspace-1';
const MAIN = 'refs/heads/main';
const UPSTREAM = 'refs/remotes/origin/main';
const TOPIC = 'refs/heads/topic';

type NoticeAnswer = Awaited<ReturnType<SourceControlNotifications['notify']>>;

/** Everything to undo once a test is over. */
const ending: (() => void)[] = [];

afterEach(() => {
	for (const end of ending.splice(0)) end();
});

/** Where each branch is, by its full name; `main` is checked out. */
type Places = Readonly<Record<string, string>>;

/*
 * main   m3 - m2 - m1
 * topic       t1 /
 */
function historyAt(places: Places): MemoryGitHistory {
	return {
		commits: [
			{ name: 'm4', parents: ['m3'] },
			{ name: 'm3', parents: ['m2'] },
			{ name: 'm2', parents: ['m1'] },
			{ name: 't1', parents: ['m1'] },
			{ name: 'm1' },
		],
		refs: Object.entries(places).map(([name, commit]) => ({
			commit,
			name,
			upstream: name === MAIN && UPSTREAM in places ? UPSTREAM : undefined,
		})),
		remotes: [
			{ fetchUrl: 'https://example.invalid/w.git', head: null, name: 'origin', pushUrl: null },
		],
	};
}

/** What a session tells once it found the repository, which the graph waits for; nothing is uncommitted. */
const FOUND: GitSummary = {
	candidates: [],
	git: { state: 'ok', version: '2.47.1' },
	repositories: [
		{
			busy: null,
			commonDirectory: null,
			counts: { index: 0, merge: 0, untracked: 0, workingTree: 0 },
			head: { branch: 'main', commit: null, detached: false, unborn: false },
			kind: 'root',
			operation: 'none',
			repository: REPOSITORY,
			revision: 1,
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

/**
 * The commands of a graph over one repository, whose resets move its branch as Git's do. A fetch finds
 * the branches at `fetched`.
 */
async function commandsAt(places: Places, fetched = places) {
	const port = new MemoryFileSessionPort({
		answering: 'immediate',
		capabilities: ['files', 'files-graph', 'files-history'],
	});
	port.makeDirectory(REPOSITORY);
	port.setRoot(WORKSPACE, REPOSITORY);
	port.git.setHistory(REPOSITORY, historyAt(places));
	port.git.setSummary(WORKSPACE, FOUND);
	port.git.handle((mutation) => {
		if (mutation.op === 'reset') {
			port.git.setHistory(REPOSITORY, historyAt({ ...places, [MAIN]: mutation.commit }));
		}
		if (mutation.op === 'fetch') port.git.setHistory(REPOSITORY, historyAt(fetched));
		return { kind: 'ok', value: { kind: 'done' } };
	});
	const session = port.open(WORKSPACE);
	const model = new GitGraphModel({
		columns: DEFAULT_GRAPH_COLUMNS,
		onColumns: () => undefined,
		onOptions: () => undefined,
		onPanes: () => undefined,
		options: DEFAULT_GRAPH_VIEW_OPTIONS,
		panes: DEFAULT_GRAPH_PANES,
		repository: REPOSITORY,
	});
	const cards: ((answer: NoticeAnswer) => void)[] = [];
	const actionRuntime = new ActionRuntime();
	const host: GitGraphHost = {
		actionRuntime,
		actionScope: actionRuntime.createScope('git-graph'),
		copyText: () => Promise.resolve(true),
		gitSessions: { each: () => () => undefined, keep: () => () => undefined },
		notifications: {
			notify: () =>
				new Promise((answer) => {
					cards.push(answer);
				}),
			showChanges: () => undefined,
			showGitOutput: () => undefined,
		},
		openChange: () => Promise.resolve(),
		openFile: () => Promise.resolve(),
		openLink: null,
		places: () => new Map(),
		platform: 'standard',
		showRepository: () => undefined,
		showWorkspace: () => undefined,
		subscribePlaces: () => () => undefined,
		unsavedFiles: { list: () => [], save: () => Promise.resolve() },
		worktrees: null,
	};
	const intl = createOrchbeeIntl('en-US');
	const commands = new GitGraphCommands({ host, intl: () => intl, model });
	const leave = model.follow(session);
	ending.push(() => {
		commands.dispose();
		leave();
		model.dispose();
	});
	await vi.waitFor(() => expect(model.state().history).not.toBeNull());
	const itemsOf = (items: readonly GraphMenuItem[]): readonly GraphMenuItem[] =>
		items.flatMap((item) => [item, ...itemsOf((item.items ?? []).flat())]);
	const asked = (): Promise<GraphDialog> =>
		vi.waitFor(() => {
			const dialog = commands.dialog.state();
			if (dialog === null) throw new Error('No dialog has opened yet.');
			return dialog;
		});
	return {
		/** What answers each card that was shown, in order. */
		cards,
		/** Runs an act from the menu of a part of the graph, and gives the dialog it asks in. */
		ask: async (target: GraphMenuTarget, act: string): Promise<GraphDialog> => {
			const item = itemsOf(commands.menu(target).flat()).find(({ id }) => id === act);
			if (item === undefined) throw new Error(`The menu has no ${act}.`);
			item.run();
			return asked();
		},
		/** The dialog that a command opens. */
		asked,
		commands,
		/** Moves branches as a terminal would, before the graph has looked again. */
		moveUnseen: (to: Places) => port.git.setHistory(REPOSITORY, historyAt(to)),
		ran: (): readonly GitMutation[] => port.git.runs().map(({ mutation }) => mutation),
	};
}

const commit = (word: string): GraphMenuTarget => ({
	commit: memoryCommitName(word),
	kind: 'commit',
});
const reference = (name: string): GraphMenuTarget => ({ kind: 'reference', name });

describe('changes that can lose work', () => {
	it('names the commits a deleted branch takes along, and lets Enter answer only without any', async () => {
		const { ask } = await commandsAt({ [MAIN]: 'm3', [TOPIC]: 't1' });
		const losing = await ask(reference(TOPIC), 'delete-branch');
		const named = losing.blocks.flatMap((block) => (block.kind === 'commits' ? block.commits : []));
		expect(named.map((each) => each.commit)).toEqual([memoryCommitName('t1')]);
		expect(losing.primary.destructive).toBe(true);

		const merged = await commandsAt({ [MAIN]: 'm3', [TOPIC]: 'm2' });
		const harmless = await merged.ask(reference(TOPIC), 'delete-branch');
		expect(harmless.primary.destructive).toBe(false);
	});

	it('leaves the files alone where a reset loses commits, and takes them along where others have those', async () => {
		const losing = await commandsAt({ [MAIN]: 'm3' });
		(await losing.ask(commit('m1'), 'reset')).primary.run();
		await vi.waitFor(() => expect(losing.ran()).toMatchObject([{ mode: 'mixed', op: 'reset' }]));

		const kept = await commandsAt({ [MAIN]: 'm3', [UPSTREAM]: 'm3' });
		(await kept.ask(commit('m1'), 'reset')).primary.run();
		await vi.waitFor(() => expect(kept.ran()).toMatchObject([{ mode: 'keep', op: 'reset' }]));
	});

	it('leaves a branch alone that got other commits since the dialog spoke of it', async () => {
		const { ask, cards, moveUnseen, ran } = await commandsAt({ [MAIN]: 'm3', [TOPIC]: 't1' });
		const reset = await ask(commit('m1'), 'reset');
		moveUnseen({ [MAIN]: 'm4', [TOPIC]: 't1' });
		reset.primary.run();
		await vi.waitFor(() => expect(cards).toHaveLength(1));

		const deletion = await ask(reference(TOPIC), 'delete-branch');
		moveUnseen({ [MAIN]: 'm4', [TOPIC]: 'm3' });
		deletion.primary.run();
		await vi.waitFor(() => expect(cards).toHaveLength(2));
		expect(ran()).toEqual([]);
	});

	it('overwrites a remote branch only where the graph showed it', async () => {
		const { asked, commands, moveUnseen, ran } = await commandsAt({
			[MAIN]: 'm3',
			[UPSTREAM]: 't1',
		});
		commands.push();
		const dialog = await asked();
		moveUnseen({ [MAIN]: 'm3', [UPSTREAM]: 'm4' });
		dialog.others.find(({ destructive }) => destructive)?.run();
		await vi.waitFor(() => expect(ran()).toHaveLength(1));
		expect(ran()[0]).toMatchObject({
			force: 'lease',
			refs: [{ expected: memoryCommitName('t1'), target: MAIN }],
		});
	});
});

describe('Pull', () => {
	it('asks how to join two branches that only the fetch showed to be apart', async () => {
		const { asked, commands, ran } = await commandsAt(
			{ [MAIN]: 'm3', [UPSTREAM]: 'm1' },
			{ [MAIN]: 'm3', [UPSTREAM]: 't1' },
		);
		commands.pull();
		const dialog = await asked();
		expect(ran()).toMatchObject([{ op: 'fetch' }]);
		dialog.primary.run();
		await vi.waitFor(() => expect(ran()).toHaveLength(2));
		expect(ran()[1]).toMatchObject({ fastForward: 'allow', op: 'merge-with' });
	});

	it('moves a branch without commits of its own forward and asks nothing', async () => {
		const { commands, ran } = await commandsAt(
			{ [MAIN]: 'm2', [UPSTREAM]: 'm1' },
			{ [MAIN]: 'm2', [UPSTREAM]: 'm3' },
		);
		commands.pull();
		await vi.waitFor(() => expect(ran()).toHaveLength(2));
		expect(ran()[1]).toMatchObject({ fastForward: 'only', op: 'merge-with' });
		expect(commands.dialog.state()).toBeNull();
	});
});

describe('Undo', () => {
	it('moves the branch back to where a reset took it from', async () => {
		const { ask, cards, ran } = await commandsAt({ [MAIN]: 'm3' });
		(await ask(commit('m2'), 'reset')).primary.run();
		await vi.waitFor(() => expect(cards).toHaveLength(1));
		cards[0]?.({ index: 0, kind: 'chosen' });
		await vi.waitFor(() => expect(ran()).toHaveLength(2));
		const [there, back] = ran();
		expect(back).toMatchObject({
			commit: memoryCommitName('m3'),
			head: memoryCommitName('m2'),
			op: 'reset',
		});
		// Git refuses any other way back once a mixed reset has changed what is staged.
		expect(there).toMatchObject({ mode: 'mixed' });
		expect(back).toMatchObject({ mode: 'mixed' });
	});

	it('moves nothing once the branch went on from there, and says so', async () => {
		const { ask, cards, moveUnseen, ran } = await commandsAt({ [MAIN]: 'm3' });
		(await ask(commit('m2'), 'reset')).primary.run();
		await vi.waitFor(() => expect(cards).toHaveLength(1));
		moveUnseen({ [MAIN]: 'm4' });
		cards[0]?.({ index: 0, kind: 'chosen' });
		await vi.waitFor(() => expect(cards).toHaveLength(2));
		expect(ran()).toHaveLength(1);
	});
});
