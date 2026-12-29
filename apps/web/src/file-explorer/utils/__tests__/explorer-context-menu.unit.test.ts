import { ActionRuntime, createTypedActionRuntime } from '@orchbee/actions';
import { createOrchbeeIntl, fileExplorerMessages } from '@orchbee/i18n';
import { describe, expect, it } from 'vitest';

import type { FileExplorerActionCatalog } from '../../../file-explorer-actions';
import type { FileOverlayOpenFile } from '../../../file-overlay';
import { MemoryFileSessionPort, type FileUndoStack } from '../../../file-session';
import { registerExplorerEditorActions } from '../../actions/registerExplorerEditorActions';
import { registerExplorerFileActions } from '../../actions/registerExplorerFileActions';
import { registerFileExplorerActions } from '../../actions/registerFileExplorerActions';
import { ExplorerEdit } from '../../model/ExplorerEdit';
import { ExplorerFileCommands } from '../../model/ExplorerFileCommands';
import { ExplorerFileContext } from '../../model/ExplorerFileContext';
import { ExplorerFileProgress } from '../../model/ExplorerFileProgress';
import { EXPLORER_MENU_COMMANDS, type ExplorerMenuTarget } from '../../model/explorer-menus';
import { ExplorerQuestions } from '../../model/ExplorerQuestions';
import { ExplorerTree } from '../../model/ExplorerTree';
import { ExplorerUndoElements } from '../../model/ExplorerUndoElements';
import { ExplorerViewMemory } from '../../model/ExplorerViewMemory';
import type { ExplorerFileOperations } from '../../types/explorer-file-operations';
import type { ExplorerMenuGroup } from '../../types/explorer-menu';
import type { ExplorerTerminals } from '../../types/explorer-terminals';
import { buildExplorerMenu } from '../buildExplorerMenu';
import {
	VSCODE_EXPLORER_CONTEXT,
	type VSCodeCondition,
	type VSCodeContextKey,
	type VSCodeMenuItem,
} from './vscode-explorer-menu';

const WORKSPACE = 'workspace';

/** What VS Code's menu knows of the item it is for and of the Explorer's clipboard. */
type MenuContext = Readonly<Record<VSCodeContextKey, boolean>> & {
	readonly resourceLangId: 'markdown' | 'plaintext';
	readonly resourceScheme: 'file';
};

/** A menu's target, the row a right click asks for it with, and what else its items depend on. */
interface MenuRequest {
	/** Whether the window has a file to compare others with. */
	readonly chosen?: true;
	readonly clicked: string | null;
	/** The rows selected with it; itself alone without them. */
	readonly selected?: readonly string[];
	readonly target: ExplorerMenuTarget;
}

/**
 * The row a right click asks for each menu with, which takes the focus as it does; the empty space
 * below the rows stands for the root and leaves no row focused.
 */
const REQUESTS: readonly MenuRequest[] = [
	{ clicked: '/w/a.txt', target: 'file' },
	{ chosen: true, clicked: '/w/a.txt', target: 'file' },
	{ clicked: '/w/a.txt', selected: ['/w/a.txt', '/w/b.md'], target: 'file' },
	{ chosen: true, clicked: '/w/a.txt', selected: ['/w/a.txt', '/w/b.md'], target: 'file' },
	{
		chosen: true,
		clicked: '/w/a.txt',
		selected: ['/w/a.txt', '/w/b.md', '/w/docs'],
		target: 'file',
	},
	{ clicked: '/w/b.md', target: 'file' },
	{ clicked: '/w/docs', target: 'folder' },
	{ clicked: null, target: 'root' },
];

/**
 * The items Orchbee adds to VS Code's menu, where they stand among VS Code's: in an existing group
 * after VS Code's items there.
 */
const ORCHBEE_ADDITIONS: readonly VSCodeMenuItem[] = [
	{
		command: 'orchbee.insertPathsIntoTerminal',
		group: 'navigation',
		orchbee: { action: 'file-explorer.paths.insert', kind: 'offered' },
		// After Open in Integrated Terminal and Open in External Terminal.
		order: 32,
		title: 'Insert Path into Terminal',
	},
	{
		command: 'orchbee.showInGitGraph',
		group: '4_timeline',
		orchbee: { action: 'file-explorer.item.show-in-git-graph', kind: 'offered' },
		// After Open Timeline.
		order: 2,
		title: 'Show in Git Graph',
	},
];

/** One item as the menu shows it: its Action, label and whether it is greyed. */
interface ShownItem {
	readonly action: string;
	readonly disabled: boolean;
	readonly label: string;
}

/**
 * VS Code's menu order: the `navigation` group first, an ungrouped item last and the other groups by
 * locale order, then by order, then by title.
 */
function compareVSCodeMenuItems(first: VSCodeMenuItem, second: VSCodeMenuItem): number {
	if (first.group !== second.group) {
		if (first.group === '') return 1;
		if (second.group === '') return -1;
		if (first.group === 'navigation') return -1;
		if (second.group === 'navigation') return 1;
		const groups = first.group.localeCompare(second.group);
		if (groups !== 0) return groups;
	}
	if (first.order !== second.order) return first.order - second.order;
	return first.title.localeCompare(second.title);
}

/**
 * The context keys VS Code sets for the item a menu is for: the root counts as a folder, every item
 * is a resource of the file system that can be written and moved to the trash, as on a local disk,
 * every file has an editor, and nothing is cut or copied.
 */
function contextOf({ chosen, clicked, selected, target }: MenuRequest): MenuContext {
	return {
		explorerResourceAvailableEditorIds: true,
		explorerResourceIsFolder: target !== 'file',
		explorerResourceIsRoot: target === 'root',
		explorerResourceMoveableToTrash: true,
		explorerResourceReadonly: false,
		fileCopied: false,
		isFileSystemResource: true,
		listDoubleSelection: selected?.length === 2,
		resourceLangId: clicked?.endsWith('.md') === true ? 'markdown' : 'plaintext',
		resourceScheme: 'file',
		resourceSelectedForCompare: chosen === true,
		resourceSet: true,
	};
}

function holds(condition: VSCodeCondition | undefined, context: MenuContext): boolean {
	if (condition === undefined) return true;
	if ('and' in condition) return condition.and.every((part) => holds(part, context));
	if ('not' in condition) return !holds(condition.not, context);
	if ('equals' in condition) return context[condition.key] === condition.equals;
	return context[condition.key];
}

/**
 * The items Orchbee offers that VS Code's menu shows for a target, with Orchbee's additions, group by
 * group, each in its alternative's place when `alternative` asks for it. Orchbee's English titles end
 * in an ellipsis where VS Code's end in three dots.
 */
function expectedGroups(request: MenuRequest, alternative: boolean): ShownItem[][] {
	const context = contextOf(request);
	const groups = new Map<string, ShownItem[]>();
	for (const item of [...VSCODE_EXPLORER_CONTEXT, ...ORCHBEE_ADDITIONS].sort(
		compareVSCodeMenuItems,
	)) {
		if (item.orchbee.kind !== 'offered' || !holds(item.when, context)) continue;
		const enabled = holds(item.precondition, context);
		const { alt } = item;
		const command =
			alternative && enabled && alt?.orchbee.kind === 'offered'
				? { action: alt.orchbee.action, title: alt.title }
				: { action: item.orchbee.action, title: item.title };
		const shown = {
			action: command.action,
			disabled: !enabled,
			label: command.title.replace(/\.\.\.$/u, '…'),
		};
		groups.set(item.group, [...(groups.get(item.group) ?? []), shown]);
	}
	return [...groups.values()];
}

function shownGroups(groups: readonly ExplorerMenuGroup[]): ShownItem[][] {
	return groups.map((group) =>
		group.map((item) => ({
			action: EXPLORER_MENU_COMMANDS[item.id].actionId,
			disabled: item.disabled,
			label: item.label,
		})),
	);
}

async function settle(): Promise<void> {
	for (let turn = 0; turn < 20; turn += 1) await Promise.resolve();
}

/** Undo that holds nothing, which the menu never reaches. */
const NO_UNDO: FileUndoStack = {
	canRedo: () => false,
	canUndo: () => false,
	newest: () => null,
	push: () => undefined,
	redo: () => Promise.resolve({ kind: 'none' }),
	subscribe: () => () => undefined,
	undo: () => Promise.resolve({ kind: 'none' }),
	undoElement: () => Promise.resolve({ kind: 'none' }),
};

/** An Explorer over a Workspace directory with its Actions, its menus, and what they run. */
async function createHarness() {
	const port = new MemoryFileSessionPort({ capabilities: ['files', 'files-edit'] });
	port.writeFile('/w/a.txt', 'a');
	port.writeFile('/w/b.md', 'b');
	port.writeFile('/w/deep/a/b/c.txt', 'c');
	port.writeFile('/w/docs/d.md', 'd');
	port.setRoot(WORKSPACE, '/w');
	const session = port.open(WORKSPACE);
	const tree = new ExplorerTree({
		locale: 'en-US',
		memory: new ExplorerViewMemory(null),
		reportUnreadable: () => undefined,
		session,
	});
	await settle();
	const runtime = new ActionRuntime();
	const scope = runtime.createScope('file-explorer');
	const typedRuntime = createTypedActionRuntime<FileExplorerActionCatalog>(runtime);
	const compared: string[][] = [];
	const copied: string[] = [];
	const revealed: string[] = [];
	let chosen = false;
	const tabs: Parameters<ExplorerTerminals['openTab']>[1][] = [];
	const openFile: FileOverlayOpenFile = () => {
		throw new Error('The menu opened a file.');
	};
	registerExplorerEditorActions({
		editors: {
			chooseToCompare: () => undefined,
			compare: (_place, left, right) => {
				compared.push([left.path, right.path]);
				return Promise.resolve({ kind: 'completed' });
			},
			compareWithChosen: () => null,
			hasChosen: () => chosen,
			openInBrowser: () => Promise.reject(new Error('The menu asked for a web page.')),
			opensInBrowser: () => false,
			openWith: () => Promise.reject(new Error('The menu asked for an editor.')),
		},
		scope,
		session,
		tree,
		typedRuntime,
	});
	registerFileExplorerActions({
		clipboard: {
			lineBreak: '\n',
			writeText: (text) => {
				copied.push(text);
				return Promise.resolve();
			},
		},
		findInFolders: () => undefined,
		localFileHost: {
			arrivingPaths: () => Promise.resolve(null),
			openFiles: () => Promise.resolve(null),
			reveal: (path) => revealed.push(path),
			saveAs: () => Promise.resolve(null),
			system: 'windows',
		},
		openFile,
		openGitGraph: () => undefined,
		openTimeline: () => undefined,
		scope,
		session,
		terminals: {
			insertPaths: () => Promise.reject(new Error('The menu typed into a terminal.')),
			insertPathsAvailability: () => ({ kind: 'enabled' }),
			insertPathsTitle: () => fileExplorerMessages.insertPaths,
			openTab: (_context, tab) => {
				tabs.push(tab);
				return Promise.resolve({ kind: 'completed' });
			},
		},
		tree,
		typedRuntime,
	});
	const operations: ExplorerFileOperations = {
		begin: () => () => undefined,
		clipboard: { get: () => null, set: () => undefined, subscribe: () => () => undefined },
		focusWindow: () => undefined,
		hold: () => null,
		tabs: { deleted: () => undefined, moved: () => undefined, unsaved: () => [] },
		undo: () => NO_UNDO,
	};
	const context = new ExplorerFileContext({
		formatMessage: (descriptor) =>
			typeof descriptor.defaultMessage === 'string' ? descriptor.defaultMessage : '',
		notifications: { notify: () => Promise.resolve({ kind: 'dismissed' }) },
		openFile,
		operations,
		progress: new ExplorerFileProgress(),
		questions: new ExplorerQuestions(),
		scope,
		session,
		settings: undefined,
		tree,
	});
	const commands = new ExplorerFileCommands({
		context,
		edit: new ExplorerEdit(),
		elements: new ExplorerUndoElements(context),
		focusTree: () => undefined,
		markClipboard: () => null,
	});
	registerExplorerFileActions({ commands, downloads: null, scope, typedRuntime });
	const runs: Promise<unknown>[] = [];
	const intl = createOrchbeeIntl('en-US');
	const menu = (target: ExplorerMenuTarget, alternative = false) =>
		buildExplorerMenu({
			alternative,
			// The English labels, which are VS Code's titles.
			formatMessage: (descriptor, values) => intl.formatMessage(descriptor, values),
			report: (_source, start) => {
				runs.push(start().completion);
			},
			scope,
			shortcutLabelForAction: () => undefined,
			target,
			terminals: { insertPathsTitle: () => fileExplorerMessages.insertPaths },
			typedRuntime,
		});
	const { state } = tree;
	if (state.kind !== 'tree') throw new Error(`The Explorer shows ${state.kind}.`);
	return {
		choose: (file: boolean) => {
			chosen = file;
		},
		compared,
		copied,
		menu,
		model: state.model,
		revealed,
		runs,
		tabs,
	};
}

describe('Explorer context menu', () => {
	it('keeps the VS Code menu data in VS Code’s menu order', () => {
		expect([...VSCODE_EXPLORER_CONTEXT].sort(compareVSCodeMenuItems)).toEqual(
			VSCODE_EXPLORER_CONTEXT,
		);
	});

	it('shows VS Code’s menu for a file, a folder and the root: its items, groups and titles', async () => {
		const { choose, menu, model } = await createHarness();
		for (const alternative of [false, true]) {
			for (const request of REQUESTS) {
				const { clicked, selected, target } = request;
				choose(request.chosen === true);
				model.setSelection(selected ?? (clicked === null ? [] : [clicked]));
				model.setFocus(clicked);
				expect({ alternative, request, groups: shownGroups(menu(target, alternative)) }).toEqual({
					alternative,
					request,
					groups: expectedGroups(request, alternative),
				});
			}
		}
	});

	// VS Code's Explorer commands act on its `getContext` rule.
	it('copies the paths of what VS Code’s Explorer commands act on, one per line, and reveals each', async () => {
		const { copied, menu, model, revealed, runs } = await createHarness();
		await model.expand('/w/deep');
		await settle();
		const cases = [
			// Nothing selected or focused, after a right click below the rows: the root.
			{ focus: null, paths: '/w', relative: '', selection: [] },
			// Several rows: each selected row in row order, a compact row with each folder it joins.
			{
				focus: '/w/a.txt',
				paths: '/w/deep\n/w/deep/a\n/w/deep/a/b\n/w/a.txt',
				relative: 'deep\ndeep/a\ndeep/a/b\na.txt',
				selection: ['/w/a.txt', '/w/deep/a/b'],
			},
			// One compact row with focus on one of its folders: that folder alone.
			{ focus: '/w/deep/a', paths: '/w/deep/a', relative: 'deep/a', selection: ['/w/deep/a/b'] },
			// Focus on a row the selection does not hold: the focused row.
			{ focus: '/w/docs', paths: '/w/docs', relative: 'docs', selection: ['/w/a.txt'] },
		];
		for (const { focus, paths, relative, selection } of cases) {
			model.setSelection(selection);
			model.setFocus(focus);
			copied.length = 0;
			revealed.length = 0;
			for (const item of menu('folder').flat()) {
				if (['copy-path', 'copy-relative-path', 'reveal-in-os'].includes(item.id)) item.run();
			}
			await Promise.all(runs);
			expect({ focus, selection, copied, revealed }).toEqual({
				focus,
				selection,
				copied: [paths, relative],
				revealed: paths.split('\n'),
			});
		}
	});

	it('compares the two selected files, the one selected first on the left', async () => {
		const { compared, menu, model, runs } = await createHarness();
		model.setSelection(['/w/b.md', '/w/a.txt']);
		model.setFocus('/w/a.txt');
		for (const item of menu('file').flat()) {
			if (item.id === 'compare-selected') item.run();
		}
		await Promise.all(runs);
		expect(compared).toEqual([['/w/b.md', '/w/a.txt']]);
	});

	// VS Code's openInIntegratedTerminal.
	it('opens a terminal at each folder and each file’s folder of what the commands act on, once', async () => {
		const { menu, model, runs, tabs } = await createHarness();
		await model.expand('/w/docs');
		await settle();
		model.setSelection(['/w/a.txt', '/w/docs', '/w/docs/d.md']);
		model.setFocus('/w/a.txt');
		for (const item of menu('file').flat()) {
			if (item.id === 'open-in-terminal') item.run();
		}
		await Promise.all(runs);
		// In row order: the folder docs, then a.txt's folder, the root.
		expect(tabs).toEqual([
			{ cwd: '/w/docs', workspaceId: WORKSPACE },
			{ cwd: '/w', workspaceId: WORKSPACE },
		]);
	});
});
