import {
	defineAction,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { fileExplorerMessages, fileOverlayMessages } from '@orchbee/i18n';

import type { FileTab } from '../../file-overlay';
import {
	WORKBENCH_ACTION_IDS,
	workbenchFileOverlayTabInput,
	type WorkbenchActionCatalog,
	type WorkbenchFileOverlayTabInput,
} from '../actions/workbench-action-ids';
import type { WorkbenchComparedFile, WorkbenchFileComparisons } from './WorkbenchFileComparisons';

interface RegisterWorkbenchFileComparisonActionsOptions {
	readonly comparisons: WorkbenchFileComparisons;
	readonly scope: ActionScope;
	/** The shown overlay's tab of this id, or its active one, now; undefined without such a tab. */
	readonly tabOf: (id: string | undefined) => FileTab | undefined;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** The Workspace whose overlay shows; a tab named in another one is not offered. */
	readonly workspaceId: string;
}

const FILE_CATEGORY = { id: 'file', title: fileOverlayMessages.categoryFile };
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
	const { input } = tab;
	switch (input.kind) {
		case 'change': {
			const { right } = input;
			return right.kind === 'file' ||
				right.kind === 'git' ||
				right.kind === 'history' ||
				right.kind === 'untitled'
				? { grant: 'quick-open', side: right }
				: null;
		}
		case 'commit-message':
		case 'file':
		case 'search-file':
			return { grant: 'quick-open', side: { kind: 'file', resource: input.resource } };
		case 'untitled':
			return { side: input };
		case 'commit-diff':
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
 * one its menu is for, or the active one, as they stand in the menu of VS Code's Open Editors. They
 * stay out of Action search, as VS Code's command palette leaves them out.
 */
export function registerWorkbenchFileComparisonActions({
	comparisons,
	scope,
	tabOf,
	typedRuntime,
	workspaceId,
}: RegisterWorkbenchFileComparisonActionsOptions): readonly ActionDisposable[] {
	const fileOf = (input: WorkbenchFileOverlayTabInput): WorkbenchComparedFile | null =>
		input === undefined || input.workspaceId === workspaceId
			? comparedFile(tabOf(input?.tabId))
			: null;
	const register = (
		id:
			| typeof WORKBENCH_ACTION_IDS.compareFileOverlayTabWithSelected
			| typeof WORKBENCH_ACTION_IDS.selectFileOverlayTabForCompare,
		title: ActionMessageDescriptor,
		offered: () => boolean,
		run: (
			context: ActionExecutionContext,
			file: WorkbenchComparedFile,
		) => ActionResult<void> | Promise<ActionResult<void>>,
	): ActionDisposable =>
		typedRuntime.register(
			scope,
			defineAction({
				category: FILE_CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: (input: WorkbenchFileOverlayTabInput) =>
						input === undefined ? `${workspaceId}:active` : `${input.workspaceId}:${input.tabId}`,
					mode: 'foreground',
				},
				getAvailability: ({ source }, input) =>
					source === 'command-surface' || !offered() || fileOf(input) === null
						? { kind: 'hidden' }
						: { kind: 'enabled' },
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
			() => comparisons.chosen(workspaceId) !== null,
			(context, file) => {
				const chosen = comparisons.chosen(workspaceId);
				if (chosen === null) return SCOPE_CHANGED;
				context.markCommitted();
				return comparisons.compare(workspaceId, chosen, file, { scope, source: 'programmatic' });
			},
		),
	];
}
