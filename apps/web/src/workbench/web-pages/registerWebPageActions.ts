import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionMessageDescriptor,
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
import type { WorkbenchWebPageState, WorkbenchWebPages } from '../types/workbench-web-pages';
import { webPageFilePath } from './webPageFilePath';
import { webPageOnlyReachableOnItsMachine } from './webPageOnlyReachableOnItsMachine';

interface RegisterWebPageActionsOptions {
	readonly clipboard: Pick<Clipboard, 'writeText'>;
	/** Opens an address in the person's browser; absent where the window has no way to. */
	readonly openExternal: ((url: string) => void) | undefined;
	/** The page with this content in the window now; null where none is. */
	readonly page: (contentId: string) => Pick<PanelWebContent, 'machine' | 'url'> | null;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	/** Desktop's pages, which run what a page shows; absent where pages show as their cards. */
	readonly webPages: WorkbenchWebPages | undefined;
}

/** What a running page does from its address bar, its `⋯` menu or its keys. */
export type WebPageCommandActionId =
	| typeof WORKBENCH_ACTION_IDS.closeWebPageDebugConnection
	| typeof WORKBENCH_ACTION_IDS.goBackWebPage
	| typeof WORKBENCH_ACTION_IDS.goForwardWebPage
	| typeof WORKBENCH_ACTION_IDS.reloadWebPage
	| typeof WORKBENCH_ACTION_IDS.resetWebPageZoom
	| typeof WORKBENCH_ACTION_IDS.stopWebPage
	| typeof WORKBENCH_ACTION_IDS.toggleWebPageDevTools
	| typeof WORKBENCH_ACTION_IDS.zoomInWebPage
	| typeof WORKBENCH_ACTION_IDS.zoomOutWebPage;

interface WebPageCommand {
	readonly id: WebPageCommandActionId;
	/** Whether the running page can do it now. */
	readonly can: (state: WorkbenchWebPageState) => boolean;
	/** Hidden rather than disabled while the page can't do it, as what only ends something open. */
	readonly hiddenUnlessAble?: true;
	readonly run: (webPages: WorkbenchWebPages, contentId: string) => void;
	readonly title: ActionMessageDescriptor;
}

/** The zoom Chromium shows a page at by default. */
const ACTUAL_SIZE_PERCENT = 100;

/**
 * What a running page does. Zoom and DevTools act on the page's popup while it shows one, as Desktop
 * routes them; navigation and the debug connection act on the page. A page that shows a card instead
 * of itself has nothing to zoom or inspect.
 */
const WEB_PAGE_COMMANDS: readonly WebPageCommand[] = [
	{
		can: (state) => state.canGoBack,
		id: WORKBENCH_ACTION_IDS.goBackWebPage,
		run: (webPages, contentId) => webPages.navigate(contentId, { kind: 'back' }),
		title: webPageMessages.goBack,
	},
	{
		can: (state) => state.canGoForward,
		id: WORKBENCH_ACTION_IDS.goForwardWebPage,
		run: (webPages, contentId) => webPages.navigate(contentId, { kind: 'forward' }),
		title: webPageMessages.goForward,
	},
	{
		can: () => true,
		id: WORKBENCH_ACTION_IDS.reloadWebPage,
		run: (webPages, contentId) => webPages.navigate(contentId, { kind: 'reload' }),
		title: webPageMessages.reload,
	},
	{
		can: (state) => state.loading,
		id: WORKBENCH_ACTION_IDS.stopWebPage,
		run: (webPages, contentId) => webPages.navigate(contentId, { kind: 'stop' }),
		title: webPageMessages.stop,
	},
	{
		can: (state) => shownItself(state),
		id: WORKBENCH_ACTION_IDS.zoomInWebPage,
		run: (webPages, contentId) => webPages.zoom(contentId, 'in'),
		title: webPageMessages.zoomIn,
	},
	{
		can: (state) => shownItself(state),
		id: WORKBENCH_ACTION_IDS.zoomOutWebPage,
		run: (webPages, contentId) => webPages.zoom(contentId, 'out'),
		title: webPageMessages.zoomOut,
	},
	{
		can: (state) => shownItself(state) && state.zoomPercent !== ACTUAL_SIZE_PERCENT,
		id: WORKBENCH_ACTION_IDS.resetWebPageZoom,
		run: (webPages, contentId) => webPages.zoom(contentId, 'reset'),
		title: webPageMessages.actualSize,
	},
	{
		can: (state) => shownItself(state),
		id: WORKBENCH_ACTION_IDS.toggleWebPageDevTools,
		run: (webPages, contentId) => webPages.toggleDevTools(contentId),
		title: webPageMessages.developerTools,
	},
	{
		can: (state) => state.debugConnection,
		hiddenUnlessAble: true,
		id: WORKBENCH_ACTION_IDS.closeWebPageDebugConnection,
		run: (webPages, contentId) => webPages.closeDebugConnection(contentId),
		title: webPageMessages.debugConnectionClose,
	},
];

/** Whether what the page shows now, its popup while it shows one, is a page rather than a card. */
function shownItself(state: WorkbenchWebPageState): boolean {
	return (state.popup === null ? state.card : state.popup.card) === null;
}

const CATEGORY = { id: 'web-page', title: webPageMessages.category };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const DISABLED: ActionAvailability = { kind: 'disabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
const COMPLETED: ActionResult<void> = { kind: 'completed' };
/** The page is gone, has no address any more, or can no longer do what was asked. */
const SCOPE_CHANGED: ActionResult<void> = { code: 'scope-changed', kind: 'blocked' };
const EXECUTION = {
	concurrency: 'parallel',
	concurrencyKey: (input: WorkbenchWebPageInput) => input.contentId,
	mode: 'foreground',
} as const;

/**
 * A page's commands. On its address: Open in System Browser, as VS Code's Simple Browser offers it,
 * unavailable for a page on another machine whose address is that machine's loopback, which this
 * computer's browser would not reach; for a page that shows a file, it opens the file in the system's
 * own program for it, where that shows the file and does not run it; and Copy URL, which copies the
 * whole address. A blank page has neither. Where Desktop runs the page: back, forward, reload, stop, zoom and DevTools, each while
 * the page can do it, and Close Debug Connection, offered only while the connection is open.
 */
export function registerWebPageActions({
	clipboard,
	openExternal,
	page,
	scope,
	typedRuntime,
	webPages,
}: RegisterWebPageActionsOptions): readonly ActionDisposable[] {
	// The address the page shows now, else the one its content opens at.
	const addressOf = (input: WorkbenchWebPageInput): string | null => {
		const shown = page(input.contentId);
		if (shown === null) return null;
		return webPages?.getSnapshot().pages.get(input.contentId)?.url ?? shown.url;
	};
	const running = (contentId: string): WorkbenchWebPageState | null =>
		page(contentId) === null ? null : (webPages?.getSnapshot().pages.get(contentId) ?? null);
	return [
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: EXECUTION,
				getAvailability: (_context, input) => {
					const shown = page(input.contentId);
					const url = addressOf(input);
					if (openExternal === undefined || shown === null || url === null) return HIDDEN;
					if (webPageFilePath(url) !== null && webPages?.opensFileOutside(url) !== true) {
						return HIDDEN;
					}
					return webPageOnlyReachableOnItsMachine({ machine: shown.machine, url })
						? DISABLED
						: ENABLED;
				},
				handler: {
					execute: (context, input) => {
						const url = addressOf(input);
						if (url === null || openExternal === undefined) return SCOPE_CHANGED;
						context.markCommitted();
						if (webPageFilePath(url) === null) openExternal(url);
						else webPages?.openFileOutside(input.contentId);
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
		...WEB_PAGE_COMMANDS.map((command) =>
			typedRuntime.register(
				scope,
				defineAction({
					category: CATEGORY,
					execution: EXECUTION,
					getAvailability: (_context, input) => {
						const state = running(input.contentId);
						if (webPages === undefined || state === null) return HIDDEN;
						if (command.can(state)) return ENABLED;
						return command.hiddenUnlessAble === true ? HIDDEN : DISABLED;
					},
					handler: {
						execute: (context, input) => {
							const state = running(input.contentId);
							if (webPages === undefined || state === null || !command.can(state)) {
								return SCOPE_CHANGED;
							}
							context.markCommitted();
							command.run(webPages, input.contentId);
							return COMPLETED;
						},
					},
					id: command.id,
					input: workbenchWebPageInput,
					title: command.title,
				}),
			),
		),
	];
}
