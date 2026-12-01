import {
	defineAction,
	type ActionDisposable,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { fileOverlayMessages, workbenchMessages } from '@orchbee/i18n';

import type { FileTab } from '../../file-overlay';
import {
	WORKBENCH_ACTION_IDS,
	workbenchFileOverlayTabInput,
	type WorkbenchActionCatalog,
	type WorkbenchFileOverlayTabInput,
} from '../actions/workbench-action-ids';

/** A tab that shows a file. */
export interface WorkbenchReopenedTab {
	readonly id: string;
	readonly input: Extract<FileTab['input'], { readonly kind: 'file' | 'search-file' }>;
}

interface RegisterWorkbenchReopenWithActionOptions {
	/**
	 * Lets the person pick the editor that shows a tab's file in the tab's place from then on; the signal
	 * ends a pick still open.
	 */
	readonly reopen: (
		context: ActionExecutionContext,
		tab: WorkbenchReopenedTab,
		signal: AbortSignal,
	) => Promise<ActionResult<void>>;
	readonly scope: ActionScope;
	/** The shown overlay's tab of this id, or its active one, now; undefined without such a tab. */
	readonly tabOf: (id: string | undefined) => FileTab | undefined;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** The Workspace whose overlay shows; a tab named in another one is not offered. */
	readonly workspaceId: string;
}

const VIEW_CATEGORY = { id: 'view', title: workbenchMessages.actionCategoryView };
/** The tab is gone, or the overlay that showed it is no longer shown. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };

/**
 * VS Code's Reopen Editor With on a tab of the shown Workspace's overlay: the one its menu is for, or
 * the active one. Every tab that shows a file offers it, as in VS Code, where the text editor is one of
 * the editors of any file; a change, or a version of a file, shows in one editor only.
 */
export function registerWorkbenchReopenWithAction({
	reopen,
	scope,
	tabOf,
	typedRuntime,
	workspaceId,
}: RegisterWorkbenchReopenWithActionOptions): ActionDisposable {
	// Aborts once the Action goes, as when another Workspace shows, so a pick still open ends with it.
	const registered = new AbortController();
	const fileTab = (input: WorkbenchFileOverlayTabInput): WorkbenchReopenedTab | null => {
		if (input !== undefined && input.workspaceId !== workspaceId) return null;
		const tab = tabOf(input?.tabId);
		return tab?.input.kind === 'file' || tab?.input.kind === 'search-file'
			? { id: tab.id, input: tab.input }
			: null;
	};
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
				fileTab(input) === null ? { kind: 'hidden' } : { kind: 'enabled' },
			handler: {
				execute: (context, input) => {
					const tab = fileTab(input);
					return tab === null
						? SCOPE_CHANGED
						: reopen(context, tab, AbortSignal.any([context.signal, registered.signal]));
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
