import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { fileBarMessages, fileSearchMessages, workbenchMessages } from '@orchbee/i18n';

import type { FileBarPosition, FileBarViewId } from '../../file-bar';
import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../actions/workbench-action-ids';

interface RegisterWorkbenchFileBarActionsOptions {
	/** Shows the Search view with its search box filled from the selected text and focused. */
	readonly findInFiles: () => void;
	/** Shows the File Bar and focuses its active view. */
	readonly focusFileBar: () => void;
	/** Shows the Explorer's Open Editors, expanded, and gives their list the keys. */
	readonly focusOpenEditors: () => void;
	/**
	 * Moves to the match after or before the selected one: in the search editor that shows, or in the
	 * Search view, which then shows and opens it, with the keys.
	 */
	readonly focusSearchResult: (direction: 'next' | 'previous') => void;
	/** Whether the File Bar shows now, which Toggle File Bar reports as its checked state. */
	readonly isVisible: boolean;
	/**
	 * Writes the File Bar's side into the user's settings and says how the write went; absent where
	 * the window has no settings to write, which offers no move.
	 */
	readonly move: ((position: FileBarPosition) => Promise<ActionResult<void>>) | undefined;
	/** The side the File Bar takes now, which decides the move each Action offers. */
	readonly position: FileBarPosition;
	/**
	 * Shows the Search view with its replace box open, where its Workspace's files can be written, and
	 * its search box filled from the selected text; the replace box takes the keys once there was
	 * text to fill, else the search box.
	 */
	readonly replaceInFiles: () => void;
	readonly scope: ActionScope;
	/** Whether the Search view has results, or a search editor shows, which their matches' moves need. */
	readonly searchHasResults: () => boolean;
	/** Shows a view and focuses it, or returns focus from that view when focused. */
	readonly showView: (view: FileBarViewId) => void;
	readonly toggle: () => void;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

const VIEW_CATEGORY = {
	id: 'view',
	title: workbenchMessages.actionCategoryView,
};
const SEARCH_CATEGORY = {
	id: 'search',
	title: workbenchMessages.actionCategorySearch,
};

/**
 * The File Bar's Actions. They exist only in a window that offers the File Bar, so a release lists
 * none of them anywhere.
 */
export function registerWorkbenchFileBarActions({
	findInFiles,
	focusFileBar,
	focusOpenEditors,
	focusSearchResult,
	isVisible,
	move,
	position,
	replaceInFiles,
	scope,
	searchHasResults,
	showView,
	toggle,
	typedRuntime,
}: RegisterWorkbenchFileBarActionsOptions): ActionDisposable {
	const execution = {
		concurrency: 'parallel',
		concurrencyKey: () => 'workbench',
		mode: 'foreground',
	} as const;
	const showViewHandler = (view: FileBarViewId) => ({
		execute: (context: ActionExecutionContext): ActionResult<void> => {
			context.markCommitted();
			showView(view);
			return { kind: 'completed' };
		},
	});
	// VS Code offers them while its Search view has results, shown or hidden, or in a search editor.
	const searchResultAvailability = (): ActionAvailability =>
		searchHasResults() ? { kind: 'enabled' } : { kind: 'hidden' };
	const searchResultHandler = (direction: 'next' | 'previous') => ({
		execute: (context: ActionExecutionContext): ActionResult<void> => {
			context.markCommitted();
			focusSearchResult(direction);
			return { kind: 'completed' };
		},
	});
	// VS Code's moves write the setting only when they change it, so each offers itself only then.
	const moveHandler = (target: FileBarPosition) => ({
		execute: (
			context: ActionExecutionContext,
		): Promise<ActionResult<void>> | ActionResult<void> => {
			if (move === undefined) return { kind: 'unsupported' };
			context.markCommitted();
			return move(target);
		},
	});
	const moveAvailability = (target: FileBarPosition) => (): ActionAvailability =>
		move === undefined || position === target ? { kind: 'hidden' } : { kind: 'enabled' };
	const otherSide: FileBarPosition = position === 'left' ? 'right' : 'left';
	const registrations = [
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: () => ({ checked: isVisible, kind: 'enabled' }),
				handler: {
					execute: (context) => {
						context.markCommitted();
						toggle();
						return { kind: 'completed' };
					},
				},
				// VS Code parity: workbench.action.toggleSidebarVisibility, on the File Bar.
				id: WORKBENCH_ACTION_IDS.toggleFileBar,
				input: noActionInput,
				title: fileBarMessages.toggle,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (context) => {
						context.markCommitted();
						focusFileBar();
						return { kind: 'completed' };
					},
				},
				// VS Code parity: workbench.action.focusSideBar, on the File Bar.
				id: WORKBENCH_ACTION_IDS.focusFileBar,
				input: noActionInput,
				title: fileBarMessages.focus,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: () => (move === undefined ? { kind: 'hidden' } : { kind: 'enabled' }),
				handler: moveHandler(otherSide),
				// VS Code parity: workbench.action.toggleSidebarPosition, on the File Bar.
				id: WORKBENCH_ACTION_IDS.toggleFileBarPosition,
				input: noActionInput,
				title: fileBarMessages.togglePosition,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: moveAvailability('left'),
				handler: moveHandler('left'),
				// VS Code parity: workbench.action.moveSideBarLeft, on the File Bar.
				id: WORKBENCH_ACTION_IDS.moveFileBarLeft,
				input: noActionInput,
				title: fileBarMessages.moveLeft,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: moveAvailability('right'),
				handler: moveHandler('right'),
				// VS Code parity: workbench.action.moveSideBarRight, on the File Bar.
				id: WORKBENCH_ACTION_IDS.moveFileBarRight,
				input: noActionInput,
				title: fileBarMessages.moveRight,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: () => ({ kind: 'enabled' }),
				handler: showViewHandler('explorer'),
				// VS Code parity: workbench.view.explorer.
				id: WORKBENCH_ACTION_IDS.showExplorer,
				input: noActionInput,
				title: fileBarMessages.showExplorer,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (context) => {
						context.markCommitted();
						focusOpenEditors();
						return { kind: 'completed' };
					},
				},
				// VS Code parity: workbench.files.action.focusOpenEditorsView.
				id: WORKBENCH_ACTION_IDS.focusOpenEditors,
				input: noActionInput,
				title: fileBarMessages.focusOpenEditors,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: () => ({ kind: 'enabled' }),
				handler: showViewHandler('search'),
				// VS Code parity: workbench.view.search.
				id: WORKBENCH_ACTION_IDS.showSearch,
				input: noActionInput,
				title: fileBarMessages.showSearch,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: VIEW_CATEGORY,
				execution,
				getAvailability: () => ({ kind: 'enabled' }),
				handler: showViewHandler('source-control'),
				// VS Code parity: workbench.view.scm.
				id: WORKBENCH_ACTION_IDS.showSourceControl,
				input: noActionInput,
				title: fileBarMessages.showSourceControl,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: SEARCH_CATEGORY,
				execution,
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (context) => {
						context.markCommitted();
						findInFiles();
						return { kind: 'completed' };
					},
				},
				// VS Code parity: workbench.action.findInFiles.
				id: WORKBENCH_ACTION_IDS.findInFiles,
				input: noActionInput,
				title: fileSearchMessages.findInFiles,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: SEARCH_CATEGORY,
				execution,
				getAvailability: () => ({ kind: 'enabled' }),
				handler: {
					execute: (context) => {
						context.markCommitted();
						replaceInFiles();
						return { kind: 'completed' };
					},
				},
				// VS Code parity: workbench.action.replaceInFiles.
				id: WORKBENCH_ACTION_IDS.replaceInFiles,
				input: noActionInput,
				title: fileSearchMessages.replaceInFiles,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: SEARCH_CATEGORY,
				execution,
				getAvailability: searchResultAvailability,
				handler: searchResultHandler('next'),
				// VS Code parity: search.action.focusNextSearchResult.
				id: WORKBENCH_ACTION_IDS.focusNextSearchResult,
				input: noActionInput,
				title: fileSearchMessages.focusNextResult,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: SEARCH_CATEGORY,
				execution,
				getAvailability: searchResultAvailability,
				handler: searchResultHandler('previous'),
				// VS Code parity: search.action.focusPreviousSearchResult.
				id: WORKBENCH_ACTION_IDS.focusPreviousSearchResult,
				input: noActionInput,
				title: fileSearchMessages.focusPreviousResult,
			}),
		),
	];
	return {
		dispose: () => {
			for (const registration of registrations) registration.dispose();
		},
	};
}
