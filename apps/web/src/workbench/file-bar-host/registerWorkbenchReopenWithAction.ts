import {
	defineAction,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { fileOverlayMessages, workbenchMessages } from '@orchbee/i18n';

import type { FileTab, FileTabs } from '../../file-overlay';
import {
	WORKBENCH_ACTION_IDS,
	workbenchFileOverlayTabInput,
	type WorkbenchActionCatalog,
	type WorkbenchFileOverlayTabInput,
} from '../actions/workbench-action-ids';
import { actedFileTabs, namedFileTab } from './file-overlay-tab-targets';

/** A tab that shows a file. */
export interface WorkbenchReopenedTab {
	readonly id: string;
	readonly input: Extract<FileTab['input'], { readonly kind: 'file' | 'search-file' }>;
	/** The machine its file is on where that is not the Workspace's: see `FileTab`. */
	readonly machine: string | undefined;
}

interface RegisterWorkbenchReopenWithActionOptions {
	/**
	 * Lets the person pick the editor that shows each tab's file in the tab's place from then on, one
	 * after another; the signal ends a pick still open.
	 */
	readonly reopen: (
		context: ActionExecutionContext,
		tabs: readonly WorkbenchReopenedTab[],
		signal: AbortSignal,
	) => Promise<ActionResult<void>>;
	readonly scope: ActionScope;
	/** The shown overlay's tabs now. */
	readonly tabs: () => FileTabs;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** The Workspace whose overlay shows; a tab named in another one is not offered. */
	readonly workspaceId: string;
}

const VIEW_CATEGORY = { id: 'view', title: workbenchMessages.actionCategoryView };
/** The tab is gone, or the overlay that showed it is no longer shown. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/** The tab where an editor shows its file; null for any other, as a change shows in one editor only. */
function reopenedTab(tab: FileTab | undefined): WorkbenchReopenedTab | null {
	return tab?.input.kind === 'file' || tab?.input.kind === 'search-file'
		? { id: tab.id, input: tab.input, machine: tab.machine }
		: null;
}

/**
 * VS Code's Reopen Editor With on a tab of the shown Workspace's overlay, the one its menu is for or
 * the active one, and on the tabs selected with it. Every tab that shows a file offers it, as in VS
 * Code, where the text editor is one of the editors of any file.
 */
export function registerWorkbenchReopenWithAction({
	reopen,
	scope,
	tabs,
	typedRuntime,
	workspaceId,
}: RegisterWorkbenchReopenWithActionOptions): ActionDisposable {
	// Aborts once the Action goes, as when another Workspace shows, so a pick still open ends with it.
	const registered = new AbortController();
	const namedTab = (input: WorkbenchFileOverlayTabInput): WorkbenchReopenedTab | null =>
		reopenedTab(namedFileTab(tabs(), workspaceId, input));
	const registration = typedRuntime.register(
		scope,
		defineAction({
			category: VIEW_CATEGORY,
			execution: {
				concurrency: 'parallel',
				concurrencyKey: (input: WorkbenchFileOverlayTabInput) =>
					input === undefined ? `${workspaceId}:active` : `${input.workspaceId}:${input.tabId}`,
				mode: 'foreground',
			},
			getAvailability: (_context, input) =>
				namedTab(input) === null ? { kind: 'hidden' } : { kind: 'enabled' },
			handler: {
				execute: (context, input) => {
					if (namedTab(input) === null) return SCOPE_CHANGED;
					const acted = actedFileTabs(tabs(), workspaceId, input);
					return reopen(
						context,
						acted.flatMap((tab) => reopenedTab(tab) ?? []),
						AbortSignal.any([context.signal, registered.signal]),
					);
				},
			},
			// VS Code parity: workbench.action.reopenWithEditor.
			id: WORKBENCH_ACTION_IDS.reopenFileOverlayTabWith,
			input: workbenchFileOverlayTabInput,
			title: fileOverlayMessages.reopenWith,
		}),
	);
	return {
		dispose: () => {
			registered.abort();
			registration.dispose();
		},
	};
}
