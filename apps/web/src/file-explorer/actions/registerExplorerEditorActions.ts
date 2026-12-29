import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionAvailabilityContext,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionMessageDescriptor,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { fileExplorerMessages, webPageMessages, workbenchMessages } from '@orchbee/i18n';

import {
	FILE_EXPLORER_ACTION_IDS,
	type FileExplorerActionCatalog,
} from '../../file-explorer-actions';
import { filePathKey, type FileResource, type FileWorkspaceSession } from '../../file-session';
import { canOpenExplorerItem } from '../model/canOpenExplorerItem';
import type { ExplorerItem } from '../model/explorer-item';
import type { ExplorerTree, ExplorerTreeState } from '../model/ExplorerTree';
import { focusedExplorerItem } from '../model/focusedExplorerItem';
import type { ExplorerFileEditors } from '../types/explorer-file-editors';

const VIEW_CATEGORY = { id: 'view', title: workbenchMessages.actionCategoryView };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
const TREE_CHANGED: ActionResult<void> = { code: 'explorer-tree-changed', kind: 'blocked' };

/** The Explorer's compare commands, Open With and Open in Browser. */
type ExplorerEditorActionId = (typeof FILE_EXPLORER_ACTION_IDS)[
	| 'compareSelected'
	| 'compareWithSelected'
	| 'openInBrowser'
	| 'openWith'
	| 'selectForCompare'];

type ShownTree = Extract<ExplorerTreeState, { readonly kind: 'tree' }>;

interface ExplorerEditorActionsOptions {
	/** The window's editors, where the files show. */
	readonly editors: ExplorerFileEditors;
	/** The Explorer's own scope. */
	readonly scope: ActionScope;
	/** The Workspace whose overlay the Explorer's files open in; null while there is none. */
	readonly session: FileWorkspaceSession | null;
	/** The tree the Actions act on; null while there is none. */
	readonly tree: ExplorerTree | null;
	/** The adapter the Actions register through, which alone runs them. */
	readonly typedRuntime: TypedActionRuntime<FileExplorerActionCatalog>;
}

function resourceOf({ path }: ExplorerItem, { rules }: ShownTree): FileResource {
	return { key: filePathKey(path, rules), path };
}

/** The selected rows' own items, in the order they were selected. */
function selectedItems({ model }: ShownTree): readonly ExplorerItem[] {
	return [...model.selection].flatMap((key) => {
		const index = model.indexOf(key);
		return index < 0 ? [] : [model.rowAt(index).element];
	});
}

/**
 * The Explorer's compare commands, Open With and Orchbee's own Open in Browser, which act on one file,
 * the focused row's, or on exactly two selected ones, as VS Code's do. They stay out of Action search, as VS Code's command
 * palette leaves them out.
 */
export function registerExplorerEditorActions({
	editors,
	scope,
	session,
	tree,
	typedRuntime,
}: ExplorerEditorActionsOptions): readonly ActionDisposable[] {
	const shownTree = (): ShownTree | null => (tree?.state.kind === 'tree' ? tree.state : null);
	/** The files a command acts on now; null where VS Code's menu leaves the command out. */
	const acted = <Files>(filesOf: (shown: ShownTree) => Files | null): Files | null => {
		const shown = shownTree();
		return shown === null ? null : filesOf(shown);
	};
	const focusedFile = (shown: ShownTree): FileResource | null => {
		const item = focusedExplorerItem(shown.model);
		return item !== null && canOpenExplorerItem(item) ? resourceOf(item, shown) : null;
	};
	const comparedFile = (shown: ShownTree): FileResource | null =>
		selectedItems(shown).length === 2 ? null : focusedFile(shown);
	const comparedFiles = (shown: ShownTree): readonly [FileResource, FileResource] | null => {
		const [left, right, ...others] = selectedItems(shown);
		if (left === undefined || right === undefined || others.length > 0) return null;
		return canOpenExplorerItem(left) && canOpenExplorerItem(right)
			? [resourceOf(left, shown), resourceOf(right, shown)]
			: null;
	};
	const register = <Files>(
		id: ExplorerEditorActionId,
		title: ActionMessageDescriptor,
		filesOf: (shown: ShownTree) => Files | null,
		run: (
			context: ActionExecutionContext,
			place: FileWorkspaceSession,
			files: Files,
		) => ActionResult<void> | Promise<ActionResult<void>>,
	) =>
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution: {
					concurrency: 'parallel',
					concurrencyKey: () => 'file-explorer',
					mode: 'foreground',
				},
				getAvailability: (context: ActionAvailabilityContext) =>
					context.source === 'command-surface' || acted(filesOf) === null ? HIDDEN : ENABLED,
				handler: {
					execute: (context) => {
						const files = acted(filesOf);
						return files === null || session === null ? TREE_CHANGED : run(context, session, files);
					},
				},
				id,
				input: noActionInput,
				title,
			}),
		);
	return [
		// VS Code parity: explorer.openWith.
		register(
			FILE_EXPLORER_ACTION_IDS.openWith,
			fileExplorerMessages.openWith,
			focusedFile,
			editors.openWith,
		),
		register(
			FILE_EXPLORER_ACTION_IDS.openInBrowser,
			webPageMessages.openInBrowser,
			(shown) => {
				const file = focusedFile(shown);
				return file !== null && session !== null && editors.opensInBrowser(session, file)
					? file
					: null;
			},
			editors.openInBrowser,
		),
		// VS Code parity: selectForCompare.
		register(
			FILE_EXPLORER_ACTION_IDS.selectForCompare,
			fileExplorerMessages.selectForCompare,
			comparedFile,
			(context, place, file) => {
				context.markCommitted();
				editors.chooseToCompare(place, file);
				return COMPLETED;
			},
		),
		// VS Code parity: compareFiles.
		register(
			FILE_EXPLORER_ACTION_IDS.compareWithSelected,
			fileExplorerMessages.compareWithSelected,
			(shown) => {
				const file = comparedFile(shown);
				return file !== null && session !== null && editors.hasChosen(session, file) ? file : null;
			},
			(context, place, file) => {
				context.markCommitted();
				return editors.compareWithChosen(place, file) ?? TREE_CHANGED;
			},
		),
		// VS Code parity: compareSelected.
		register(
			FILE_EXPLORER_ACTION_IDS.compareSelected,
			fileExplorerMessages.compareSelected,
			comparedFiles,
			(context, place, [left, right]) => {
				context.markCommitted();
				return editors.compare(place, left, right);
			},
		),
	];
}
