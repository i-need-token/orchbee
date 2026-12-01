import { ActionRuntime, createTypedActionRuntime } from '@orchbee/actions';
import { createOrchbeeIntl } from '@orchbee/i18n';

import { FILE_OVERLAY_ACTION_IDS, type FileOverlayActionCatalog } from '../../../file-overlay';
import {
	type DesktopFileDownloads,
	filePathKey,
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
import type { ExplorerItem } from '../explorer-item';
import { ExplorerFileContext } from '../ExplorerFileContext';
import { ExplorerFileDownloads } from '../ExplorerFileDownloads';
import { ExplorerFileImports } from '../ExplorerFileImports';
import { ExplorerFileProgress } from '../ExplorerFileProgress';
import { ExplorerFileTransfers } from '../ExplorerFileTransfers';
import { type ExplorerAnswer, ExplorerQuestions } from '../ExplorerQuestions';
import { ExplorerTree } from '../ExplorerTree';
import { ExplorerUndoElements } from '../ExplorerUndoElements';
import { ExplorerViewMemory } from '../ExplorerViewMemory';

export const RULES = { caseSensitive: true, os: 'linux', separator: '/' } as const;
const WORKSPACE = 'workspace';

type Card = Parameters<FileExplorerNotifications['notify']>[0];
type Notified = Awaited<ReturnType<FileExplorerNotifications['notify']>>;

interface ShownCard extends Card {
	readonly settle: (answer: Notified) => void;
}

/** An Explorer's file operations, its machine, and what came of them. */
interface ExplorerFiles {
	/** Answers the question that shows, and returns what it asked. */
	readonly answer: (choice: ExplorerAnswer['choice']) => Promise<string>;
	/** Waits for a request while the machine answers all that waits. */
	readonly answered: <Value>(request: Promise<Value>) => Promise<Value>;
	readonly cards: readonly ShownCard[];
	/** Downloads the selection to where `downloads` puts each item. */
	readonly download: (downloads: DesktopFileDownloads) => Promise<void>;
	/** The undo stack, oldest first. */
	readonly elements: readonly FileUndoElement[];
	/** Answers every request that waits until nothing more comes of it. */
	readonly flush: () => Promise<void>;
	readonly imports: ExplorerFileImports;
	/** What the overlay's tabs heard moved. */
	readonly moved: readonly ExplorerMovedFile[];
	/** The paths opened in the overlay. */
	readonly opened: readonly string[];
	readonly port: MemoryFileSessionPort;
	/** The content of each of these paths; null for one where nothing stands. */
	readonly read: (...paths: readonly string[]) => Promise<readonly (string | null)[]>;
	/** Makes the rows of these paths the ones commands act on, with the focus on the last. */
	readonly select: (...paths: readonly string[]) => Promise<void>;
	readonly transfers: ExplorerFileTransfers;
}

/** A row of the Explorer; a path that ends in a slash is a folder's. */
export function explorerItem(named: string): ExplorerItem {
	const directory = named.endsWith('/');
	const path = directory ? named.slice(0, -1) : named;
	const name = filePathName(path, RULES);
	return {
		directory,
		entry: {
			ignored: false,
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

/**
 * An Explorer on `/w` whose machine answers only when it is told to. A file holds `text of` its
 * path, and a path that ends in a slash is a folder.
 */
export async function createExplorerFiles(files: readonly string[]): Promise<ExplorerFiles> {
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
		begin: () => () => undefined,
		clipboard: { get: () => null, set: () => undefined, subscribe: () => () => undefined },
		downloads: null,
		focusWindow: () => undefined,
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
	const undoElements = new ExplorerUndoElements(context);
	return {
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
		download: (downloads) => answered(new ExplorerFileDownloads({ context, downloads }).download()),
		elements,
		flush,
		imports: new ExplorerFileImports({ context, elements: undoElements }),
		moved,
		opened,
		port,
		read: async (...paths) =>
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
		select: async (...paths) => {
			for (const path of paths) await answered(tree.select(path));
			const { state } = tree;
			if (state.kind === 'tree') {
				state.model.setSelection(paths.map((path) => filePathKey(path, RULES)));
			}
		},
		transfers: new ExplorerFileTransfers({ context, elements: undoElements }),
	};
}
