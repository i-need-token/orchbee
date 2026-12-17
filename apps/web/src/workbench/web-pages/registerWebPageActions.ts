import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { webPageMessages } from '@orchbee/i18n';

import type { PanelWebContent } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import {
	WORKBENCH_ACTION_IDS,
	workbenchWebPageInput,
	type WorkbenchActionCatalog,
	type WorkbenchWebPageInput,
} from '../actions/workbench-action-ids';
import { webPageOnlyReachableOnItsMachine } from './web-page-addresses';

interface RegisterWebPageActionsOptions {
	readonly clipboard: Pick<Clipboard, 'writeText'>;
	/** Opens an address in the person's browser; absent where the window has no way to. */
	readonly openExternal: ((url: string) => void) | undefined;
	/** The page with this content in the window now; null where none is. */
	readonly page: (contentId: string) => PanelWebContent | null;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
}

const CATEGORY = { id: 'web-page', title: webPageMessages.category };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const DISABLED: ActionAvailability = { kind: 'disabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
/** The page is gone, or has no address any more. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };
const EXECUTION = {
	concurrency: 'parallel',
	concurrencyKey: (input: WorkbenchWebPageInput) => input.contentId,
	mode: 'foreground',
} as const;

/**
 * A page's commands on its address: Open in System Browser, as VS Code's Simple Browser offers it,
 * unavailable for a page on another machine whose address is that machine's loopback, which this
 * computer's browser would not reach; and Copy URL, which copies the whole address. A blank page has
 * neither.
 */
export function registerWebPageActions({
	clipboard,
	openExternal,
	page,
	scope,
	typedRuntime,
}: RegisterWebPageActionsOptions): readonly ActionDisposable[] {
	const addressOf = (input: WorkbenchWebPageInput): string | null =>
		page(input.contentId)?.url ?? null;
	return [
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: EXECUTION,
				getAvailability: (_context, input) => {
					const shown = page(input.contentId);
					if (openExternal === undefined || shown === null || shown.url === null) return HIDDEN;
					return webPageOnlyReachableOnItsMachine(shown) ? DISABLED : ENABLED;
				},
				handler: {
					execute: (context, input) => {
						const url = addressOf(input);
						if (url === null || openExternal === undefined) return SCOPE_CHANGED;
						context.markCommitted();
						openExternal(url);
						return COMPLETED;
					},
				},
				id: WORKBENCH_ACTION_IDS.openWebPageInSystemBrowser,
				input: workbenchWebPageInput,
				title: webPageMessages.openInSystemBrowser,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: EXECUTION,
				getAvailability: (_context, input) => (addressOf(input) === null ? HIDDEN : ENABLED),
				handler: {
					execute: async (context, input) => {
						const url = addressOf(input);
						if (url === null) return SCOPE_CHANGED;
						context.markCommitted();
						try {
							await clipboard.writeText(url);
						} catch {
							return { failure: { code: 'clipboard-write-failed' }, kind: 'failed' };
						}
						return COMPLETED;
					},
				},
				id: WORKBENCH_ACTION_IDS.copyWebPageUrl,
				input: workbenchWebPageInput,
				title: webPageMessages.copyUrl,
			}),
		),
	];
}
