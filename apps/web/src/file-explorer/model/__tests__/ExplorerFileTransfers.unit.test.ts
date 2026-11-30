import { ActionRuntime, createTypedActionRuntime } from '@orchbee/actions';
import { createOrchbeeIntl } from '@orchbee/i18n';
import { afterEach, describe, expect, it, vi } from 'vitest';

import { FILE_OVERLAY_ACTION_IDS, type FileOverlayActionCatalog } from '../../../file-overlay';
import {
	filePathName,
	type FileUndoElement,
	type FileUndoStack,
	MemoryFileSessionPort,
} from '../../../file-session';
import type {
	ExplorerFileOperations,
	ExplorerMovedFile,
} from '../../types/explorer-file-operations';
import type { FileExplorerNotifications } from '../../types/file-explorer-notifications';
import { explorerDropReaction } from '../explorer-drop';
import type { ExplorerItem } from '../explorer-item';
import { ExplorerFileContext } from '../ExplorerFileContext';
import { ExplorerFileProgress } from '../ExplorerFileProgress';
import { ExplorerFileTransfers } from '../ExplorerFileTransfers';
import { type ExplorerAnswer, ExplorerQuestions } from '../ExplorerQuestions';
import { ExplorerTree } from '../ExplorerTree';
import { ExplorerUndoElements } from '../ExplorerUndoElements';
import { ExplorerViewMemory } from '../ExplorerViewMemory';

const RULES = { caseSensitive: true, os: 'linux', separator: '/' } as const;
const WORKSPACE = 'workspace';

type Card = Parameters<FileExplorerNotifications['notify']>[0];
type Notified = Awaited<ReturnType<FileExplorerNotifications['notify']>>;

interface ShownCard extends Card {
	readonly settle: (answer: Notified) => void;
}

/** A row of the Explorer; a path that ends in a slash is a folder's. */
function item(named: string): ExplorerItem {
	const directory = named.endsWith('/');
	const path = directory ? named.slice(0, -1) : named;
	const name = filePathName(path, RULES);
	return {
		directory,
		entry: {
			mtimeMs: 0,
			name,
			readonly: false,
			size: 0,
			symlink: false,
			type: directory ? 'directory' : 'file',
			unrepresentable: false,
		},
		excluded: false,
		name,
		path,
	};
}

async function settle(): Promise<void> {
	for (let turn = 0; turn < 50; turn += 1) await Promise.resolve();
}

/** An Explorer on `/w` whose machine answers only when it is told to. */
async function createHarness(files: readonly string[]) {
	const port = new MemoryFileSessionPort({
		answering: 'manual',
		capabilities: ['files', 'files-edit'],
	});
	for (const path of files) {
		if (path.endsWith('/')) port.makeDirectory(path.slice(0, -1));
		else port.writeFile(path, `text of ${path}`);
	}
	port.setRoot(WORKSPACE, '/w');
	const session = port.open(WORKSPACE);
	const tree = new ExplorerTree({
		locale: 'en-US',
		memory: new ExplorerViewMemory(null),
		reportUnreadable: () => undefined,
		session,
	});
	/** Answers every request that waits until nothing more comes of it. */
	const flush = async (): Promise<void> => {
		do await settle();
		while (port.flush() > 0);
	};
	await flush();
	const answered = async <Value>(request: Promise<Value>): Promise<Value> => {
		await flush();
		return request;
	};
	const cards: ShownCard[] = [];
	const elements: FileUndoElement[] = [];
	const moved: ExplorerMovedFile[] = [];
	const opened: string[] = [];
	const questions = new ExplorerQuestions();
	const stack: FileUndoStack = {
		canRedo: () => false,
		canUndo: () => false,
		newest: () => null,
		push: (element) => elements.push(element),
		redo: () => Promise.resolve({ kind: 'none' }),
		subscribe: () => () => undefined,
		undo: () => Promise.resolve({ kind: 'none' }),
		undoElement: () => Promise.resolve({ kind: 'none' }),
	};
	const operations: ExplorerFileOperations = {
		clipboard: { get: () => null, set: () => undefined, subscribe: () => () => undefined },
		hold: () => ({ release: () => undefined, session }),
		tabs: {
			deleted: () => undefined,
			moved: (_workspaceId, moves) => moved.push(...moves),
			unsaved: () => [],
		},
		undo: () => stack,
	};
	const intl = createOrchbeeIntl('en-US');
	const runtime = new ActionRuntime();
	const scope = runtime.createScope('file-explorer');
	const typedRuntime = createTypedActionRuntime<FileOverlayActionCatalog>(runtime);
	const context = new ExplorerFileContext({
		formatMessage: (descriptor, values) => intl.formatMessage(descriptor, values),
		notifications: {
			notify: (card) =>
				new Promise((resolve) => {
					cards.push({ ...card, settle: resolve });
				}),
		},
		openFile: (input, invocation) => {
			if ('resource' in input) opened.push(input.resource.path);
			return typedRuntime.execute(FILE_OVERLAY_ACTION_IDS.openFile, input, invocation);
		},
		operations,
		progress: new ExplorerFileProgress(),
		questions,
		scope,
		session,
		settings: undefined,
		tree,
	});
	const transfers = new ExplorerFileTransfers({
		context,
		elements: new ExplorerUndoElements(context),
	});
	return {
		/** Answers the question that shows, and returns what it asked. */
		answer: async (choice: ExplorerAnswer['choice']): Promise<string> => {
			await settle();
			const question = questions.getSnapshot();
			if (question === null) throw new Error('The Explorer asks nothing.');
			questions.answer({ checked: false, choice });
			await settle();
			return question.message;
		},
		answered,
		cards,
		elements,
		flush,
		moved,
		opened,
		port,
		/** The content of each of these paths; null for one where nothing stands. */
		read: async (...paths: readonly string[]): Promise<readonly (string | null)[]> =>
			Promise.all(
				paths.map(async (path) => {
					const read = session.content.read(
						{ limit: 1000, mode: 'text', path },
						new AbortController().signal,
					);
					const result = await answered(read);
					if (result.kind === 'error') return null;
					return result.value.kind === 'text' ? result.value.text : '';
				}),
			),
		transfers,
	};
}

afterEach(() => {
	vi.useRealTimers();
});

describe('drops in the Explorer', () => {
	it('take and refuse what VS Code’s Explorer does', () => {
		const place = { root: '/w', rules: RULES };
		const take = (
			dragged: readonly string[],
			target: string | null,
			copies: boolean,
		): string | null => {
			const reaction = explorerDropReaction(
				dragged.map(item),
				target === null ? null : item(target),
				{ ...place, copies },
			);
			if (reaction === null) return null;
			return reaction.bubble === 'up' ? 'its folder' : 'here';
		};
		// Into a folder, and into a file's folder.
		expect(take(['/w/a.txt'], '/w/docs/', false)).toBe('here');
		expect(take(['/w/a.txt'], '/w/docs/d.md', false)).toBe('its folder');
		// Onto itself, or onto something inside itself, whether it would move or copy.
		for (const copies of [false, true]) {
			expect(take(['/w/a.txt'], '/w/a.txt', copies)).toBeNull();
			expect(take(['/w/docs/'], '/w/docs/', copies)).toBeNull();
			expect(take(['/w/docs/'], '/w/docs/d.md', copies)).toBeNull();
			expect(take(['/w/docs/', '/w/a.txt'], '/w/docs/sub/', copies)).toBeNull();
		}
		// Into the folder it is in already, which a copy may take and a move may not.
		expect(take(['/w/docs/d.md'], '/w/docs/', false)).toBeNull();
		expect(take(['/w/docs/d.md', '/w/a.txt'], '/w/docs/', false)).toBeNull();
		expect(take(['/w/docs/d.md'], '/w/docs/', true)).toBe('here');
		// Below the rows, unless everything it moves is there already.
		expect(take(['/w/a.txt'], null, false)).toBeNull();
		expect(take(['/w/a.txt', '/w/docs/d.md'], null, false)).toBe('here');
		expect(take(['/w/a.txt'], null, true)).toBe('here');
	});

	it('move what has its place free, merge and replace the rest, and undo all but the merge', async () => {
		const harness = await createHarness([
			'/w/a.txt',
			'/w/b.txt',
			'/w/lib/x.ts',
			'/w/into/b.txt',
			'/w/into/lib/x.ts',
			'/w/into/lib/y.ts',
		]);
		const done = harness.transfers.drop(
			[item('/w/a.txt'), item('/w/b.txt'), item('/w/lib/')],
			item('/w/into/'),
			false,
		);
		expect(await harness.answer('primary')).toBe(
			'Are you sure you want to move the following 3 files into “into”?',
		);
		await harness.flush();
		expect(await harness.answer('primary')).toBe(
			'The following 2 files and/or folders already exist in the destination folder. Do you want to merge or replace them?',
		);
		await harness.answered(done);
		expect(
			await harness.read(
				'/w/into/a.txt',
				'/w/into/b.txt',
				'/w/into/lib/x.ts',
				'/w/into/lib/y.ts',
				'/w/a.txt',
				'/w/b.txt',
				'/w/lib/x.ts',
			),
		).toEqual([
			'text of /w/a.txt',
			'text of /w/b.txt',
			'text of /w/lib/x.ts',
			'text of /w/into/lib/y.ts',
			null,
			null,
			null,
		]);
		expect(harness.moved).toEqual([
			{ from: '/w/a.txt', to: '/w/into/a.txt' },
			{ from: '/w/b.txt', replaced: 'replace', to: '/w/into/b.txt' },
			{ from: '/w/lib', replaced: 'merge', to: '/w/into/lib' },
		]);
		const [element] = harness.elements;
		expect(harness.elements).toHaveLength(1);
		await harness.answered(element?.undo(new AbortController().signal) ?? Promise.resolve(null));
		expect(await harness.read('/w/a.txt', '/w/b.txt', '/w/into/b.txt', '/w/into/lib/x.ts')).toEqual(
			['text of /w/a.txt', 'text of /w/b.txt', null, 'text of /w/lib/x.ts'],
		);
		expect(harness.cards).toEqual([]);
	});

	it('change nothing once a question is declined', async () => {
		const harness = await createHarness(['/w/a.txt', '/w/into/a.txt']);
		const drop = (): Promise<void> =>
			harness.transfers.drop([item('/w/a.txt')], item('/w/into/'), false);
		const declined = drop();
		await harness.answer('cancel');
		await harness.answered(declined);
		const kept = drop();
		await harness.answer('primary');
		await harness.flush();
		expect(await harness.answer('cancel')).toBe(
			'A file or folder with the name “a.txt” already exists in the destination folder. Do you want to replace it?',
		);
		await harness.answered(kept);
		expect(await harness.read('/w/a.txt', '/w/into/a.txt')).toEqual([
			'text of /w/a.txt',
			'text of /w/into/a.txt',
		]);
		expect(harness.elements).toEqual([]);
	});

	it('stop where they are called off, with what they moved to undo', async () => {
		const harness = await createHarness(['/w/a.txt', '/w/b.txt', '/w/c.txt', '/w/into/']);
		vi.useFakeTimers();
		const done = harness.transfers.drop(
			[item('/w/a.txt'), item('/w/b.txt'), item('/w/c.txt')],
			item('/w/into/'),
			false,
		);
		await harness.answer('primary');
		// What stands where they go, and then the first move, which takes its time.
		harness.port.flush();
		await vi.advanceTimersByTimeAsync(900);
		const [card] = harness.cards;
		expect(card).toMatchObject({ buttons: ['Cancel'], message: 'Moving 3 files' });
		card?.settle({ index: 0, kind: 'chosen' });
		await harness.answered(done);
		expect(card?.signal?.aborted).toBe(true);
		expect(harness.cards).toHaveLength(1);
		expect(await harness.read('/w/into/a.txt', '/w/b.txt', '/w/c.txt', '/w/into/b.txt')).toEqual([
			'text of /w/a.txt',
			'text of /w/b.txt',
			'text of /w/c.txt',
			null,
		]);
		expect(harness.elements.map((element) => element.label)).toEqual(['Move a.txt']);
	});

	it('go on past an item that is gone, and say so once', async () => {
		const harness = await createHarness(['/w/a.txt', '/w/b.txt', '/w/c.txt', '/w/into/']);
		const done = harness.transfers.drop(
			[item('/w/a.txt'), item('/w/b.txt'), item('/w/c.txt')],
			item('/w/into/'),
			false,
		);
		await harness.answer('primary');
		harness.port.remove('/w/b.txt');
		await harness.answered(done);
		expect(harness.cards.map(({ message }) => message)).toEqual([
			'Unable to move “b.txt” (it does not exist)',
		]);
		expect(harness.moved.map(({ to }) => to)).toEqual(['/w/into/a.txt', '/w/into/c.txt']);
	});

	it('leave an item where the first of two drops took it', async () => {
		const harness = await createHarness(['/w/a.txt', '/w/one/', '/w/two/']);
		const first = harness.transfers.drop([item('/w/a.txt')], item('/w/one/'), false);
		const second = harness.transfers.drop([item('/w/a.txt')], item('/w/two/'), false);
		expect(await harness.answer('primary')).toBe(
			'Are you sure you want to move “a.txt” into “one”?',
		);
		expect(await harness.answer('primary')).toBe(
			'Are you sure you want to move “a.txt” into “two”?',
		);
		await harness.answered(Promise.all([first, second]));
		expect(await harness.read('/w/one/a.txt', '/w/two/a.txt')).toEqual(['text of /w/a.txt', null]);
		expect(harness.elements).toHaveLength(1);
		expect(harness.cards).toHaveLength(1);
	});

	it('copy under the next free name, open the files, and undo and redo the copy', async () => {
		const harness = await createHarness(['/w/a.txt', '/w/lib/x.ts']);
		await harness.answered(harness.transfers.drop([item('/w/a.txt'), item('/w/lib/')], null, true));
		const copies = ['/w/a copy.txt', '/w/lib copy/x.ts'];
		expect(await harness.read(...copies)).toEqual(['text of /w/a.txt', 'text of /w/lib/x.ts']);
		expect(harness.opened).toEqual(['/w/a copy.txt']);
		const [element] = harness.elements;
		expect(element).toMatchObject({
			confirmBeforeUndo: true,
			label: 'Copy 2 files and folders',
		});
		const { signal } = new AbortController();
		await harness.answered(element?.undo(signal) ?? Promise.resolve(null));
		expect(await harness.read(...copies)).toEqual([null, null]);
		await harness.answered(element?.redo(signal) ?? Promise.resolve(null));
		expect(await harness.read('/w/a copy.txt')).toEqual(['text of /w/a.txt']);
	});
});
