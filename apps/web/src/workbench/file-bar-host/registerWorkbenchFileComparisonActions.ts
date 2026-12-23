import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { fileExplorerMessages, fileOverlayMessages } from '@orchbee/i18n';

import type { FileTab, FileTabs } from '../../file-overlay';
import {
	WORKBENCH_ACTION_IDS,
	workbenchFileOverlayTabInput,
	workbenchFileOverlayTabTargetInput,
	type WorkbenchActionCatalog,
	type WorkbenchFileOverlayTabInput,
	type WorkbenchFileOverlayTabTargetInput,
} from '../actions/workbench-action-ids';
import { actedFileTabs, namedFileTab } from './file-overlay-tab-targets';
import type { WorkbenchComparedFile, WorkbenchFileComparisons } from './WorkbenchFileComparisons';

interface RegisterWorkbenchFileComparisonActionsOptions {
	readonly comparisons: WorkbenchFileComparisons;
	readonly scope: ActionScope;
	/** The shown overlay's tabs now. */
	readonly tabs: () => FileTabs;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** The Workspace whose overlay shows; a tab named in another one is not offered. */
	readonly workspaceId: string;
}

const FILE_CATEGORY = { id: 'file', title: fileOverlayMessages.categoryFile };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
/** The tab is gone, or the overlay that showed it is no longer shown. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/**
 * What a tab compares: the file it shows, a new file's text, or what a diff shows on its right, which
 * VS Code takes for any editor of a file or of a file system's version of one; null for any other. The
 * person has the file open, which admits it wherever it is.
 */
function comparedFile(tab: FileTab | undefined): WorkbenchComparedFile | null {
	if (tab === undefined) return null;
	const { input, machine, terminal } = tab;
	// It compares where its tab reads its files.
	const place = { grant: 'quick-open', machine, terminal } as const;
	switch (input.kind) {
		case 'change': {
			const { right } = input;
			if (right.kind === 'untitled') return { grant: 'quick-open', side: right };
			return right.kind === 'file' || right.kind === 'git' || right.kind === 'history'
				? { ...place, side: right }
				: null;
		}
		case 'commit-message':
		case 'file':
		case 'search-file':
			return { ...place, side: { kind: 'file', resource: input.resource } };
		case 'untitled':
			return { side: input };
		case 'commit-diff':
		case 'git-graph':
		case 'git-output':
		case 'markdown-preview':
		case 'multi-diff':
		case 'search-editor':
		case 'stash-diff':
			return null;
	}
}

/**
 * VS Code's Select for Compare and Compare with Selected on a tab of the shown Workspace's overlay: the
 * one its menu is for, or the active one, as they stand in the menu of VS Code's Open Editors, and
 * Compare Selected on two selected tabs, whose menus offer it in place of those. They stay out of Action
 * search, as VS Code's command palette leaves them out.
 */
export function registerWorkbenchFileComparisonActions({
	comparisons,
	scope,
	tabs,
	typedRuntime,
	workspaceId,
}: RegisterWorkbenchFileComparisonActionsOptions): readonly ActionDisposable[] {
	const invocation = { scope, source: 'programmatic' } as const;
	const execution = {
		concurrency: 'parallel',
		concurrencyKey: (input: WorkbenchFileOverlayTabInput) =>
			input === undefined ? `${workspaceId}:active` : `${input.workspaceId}:${input.tabId}`,
		mode: 'foreground',
	} as const;
	const fileOf = (input: WorkbenchFileOverlayTabInput): WorkbenchComparedFile | null =>
		comparedFile(namedFileTab(tabs(), workspaceId, input));
	/** Whether a tab's menu is for one of exactly two selected tabs. */
	const isOfPair = (input: WorkbenchFileOverlayTabInput): boolean =>
		input !== undefined && actedFileTabs(tabs(), workspaceId, input).length === 2;
	/**
	 * The two selected tabs' files, the one the menu is for first; null for any other selection, and
	 * where one shows a change, which VS Code compares with nothing here.
	 */
	const pairOf = (
		input: WorkbenchFileOverlayTabTargetInput,
	): readonly [WorkbenchComparedFile, WorkbenchComparedFile] | null => {
		if (!isOfPair(input)) return null;
		const [left, right] = actedFileTabs(tabs(), workspaceId, input).map((tab) =>
			tab.input.kind === 'change' ? null : comparedFile(tab),
		);
		return left && right && comparisons.canCompare(left, right) ? [left, right] : null;
	};
	const register = (
		id:
			| typeof WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSelected
			| typeof WORKBENCH_ACTION_IDS.selectFileOverlayTabForCompare,
		title: ActionMessageDescriptor,
		offered: (file: WorkbenchComparedFile) => boolean,
		run: (
			context: ActionExecutionContext,
			file: WorkbenchComparedFile,
		) => ActionResult<void> | Promise<ActionResult<void>>,
	): ActionDisposable =>
		typedRuntime.register(
			scope,
			defineAction({
				category: FILE_CATEGORY,
				execution,
				getAvailability: ({ source }, input) => {
					if (source === 'command-surface' || isOfPair(input)) return HIDDEN;
					const file = fileOf(input);
					return file === null || !offered(file) ? HIDDEN : ENABLED;
				},
				handler: {
					execute: (context, input) => {
						const file = fileOf(input);
						return file === null ? SCOPE_CHANGED : run(context, file);
					},
				},
				id,
				input: workbenchFileOverlayTabInput,
				title,
			}),
		);
	return [
		// VS Code parity: selectForCompare.
		register(
			WORKBENCH_ACTION_IDS.selectFileOverlayTabForCompare,
			fileExplorerMessages.selectForCompare,
			() => true,
			(context, file) => {
				context.markCommitted();
				comparisons.choose(workspaceId, file);
				return COMPLETED;
			},
		),
		// VS Code parity: compareFiles.
		register(
			WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSelected,
			fileExplorerMessages.compareWithSelected,
			(file) => comparisons.chosen(workspaceId, file) !== null,
			(context, file) => {
				const chosen = comparisons.chosen(workspaceId, file);
				if (chosen === null) return SCOPE_CHANGED;
				context.markCommitted();
				return comparisons.compare(workspaceId, chosen, file, invocation);
			},
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: FILE_CATEGORY,
				execution,
				getAvailability: (_context, input) => (pairOf(input) === null ? HIDDEN : ENABLED),
				handler: {
					execute: (context, input) => {
						const pair = pairOf(input);
						if (pair === null) return SCOPE_CHANGED;
						context.markCommitted();
						return comparisons.compare(workspaceId, ...pair, invocation);
					},
				},
				// VS Code parity: compareSelected.
				id: WORKBENCH_ACTION_IDS.compareSelectedFileOverlayTabs,
				input: workbenchFileOverlayTabTargetInput,
				title: fileExplorerMessages.compareSelected,
			}),
		),
	];
}
