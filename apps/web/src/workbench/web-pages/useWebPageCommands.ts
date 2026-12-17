import {
	createTypedActionRuntime,
	type ActionInvocationSource,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, webPageMessages, type MessageDescriptor } from '@orchbee/i18n';
import type { ProductIconName } from '@orchbee/ui/components';
import * as React from 'react';

import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../actions/workbench-action-ids';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchActionMenuCommand } from '../types/workbench-action-menu';
import type { WorkbenchMachineMarks } from '../types/workbench-other-machines';
import type { WorkbenchShortcutPlatform } from '../types/workbench-shortcut-platform';
import type {
	WorkbenchWebPageCommand,
	WorkbenchWebPageCommands,
	WorkbenchWebPages,
} from '../types/workbench-web-pages';
import { findWorkbenchWebPage } from './findWorkbenchWebPage';
import { registerWebPageActions, type WebPageCommandActionId } from './registerWebPageActions';
import { webPageKeyLabel } from './web-page-shortcuts';
import type { WebPeek } from './WebPeek';

interface UseWebPageCommandsOptions {
	readonly actionRuntime: ActionRuntime;
	readonly machineMarks: WorkbenchMachineMarks | undefined;
	readonly openExternal: ((url: string) => void) | undefined;
	/** The window's Peek, whose page takes the same commands; null where the window shows none. */
	readonly peek: WebPeek | null;
	readonly platform: WorkbenchShortcutPlatform;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The Workbench's scope, where the commands are registered and run. */
	readonly scope: ActionScope;
	readonly webPages: WorkbenchWebPages | undefined;
}

type WebPageAddressActionId =
	| typeof WORKBENCH_ACTION_IDS.copyWebPageUrl
	| typeof WORKBENCH_ACTION_IDS.openWebPageInSystemBrowser;

interface WebPageRowLook {
	readonly detail?: string | undefined;
	readonly icon: ProductIconName;
	readonly label: MessageDescriptor;
	readonly shortcut?: string | undefined;
}

const COMMAND_ROWS: Readonly<
	Record<WorkbenchWebPageCommand, WebPageRowLook & { readonly actionId: WebPageCommandActionId }>
> = {
	'actual-size': {
		actionId: WORKBENCH_ACTION_IDS.resetWebPageZoom,
		icon: 'screen-normal',
		label: webPageMessages.actualSize,
	},
	back: {
		actionId: WORKBENCH_ACTION_IDS.goBackWebPage,
		icon: 'arrow-left',
		label: webPageMessages.goBack,
	},
	'close-debug-connection': {
		actionId: WORKBENCH_ACTION_IDS.closeWebPageDebugConnection,
		icon: 'debug-disconnect',
		label: webPageMessages.debugConnectionClose,
	},
	devtools: {
		actionId: WORKBENCH_ACTION_IDS.toggleWebPageDevTools,
		icon: 'tools',
		label: webPageMessages.developerTools,
	},
	forward: {
		actionId: WORKBENCH_ACTION_IDS.goForwardWebPage,
		icon: 'arrow-right',
		label: webPageMessages.goForward,
	},
	reload: {
		actionId: WORKBENCH_ACTION_IDS.reloadWebPage,
		icon: 'refresh',
		label: webPageMessages.reload,
	},
	stop: { actionId: WORKBENCH_ACTION_IDS.stopWebPage, icon: 'close', label: webPageMessages.stop },
	'zoom-in': {
		actionId: WORKBENCH_ACTION_IDS.zoomInWebPage,
		icon: 'zoom-in',
		label: webPageMessages.zoomIn,
	},
	'zoom-out': {
		actionId: WORKBENCH_ACTION_IDS.zoomOutWebPage,
		icon: 'zoom-out',
		label: webPageMessages.zoomOut,
	},
};

/**
 * Registers a page's commands in the window, and gives what runs them, the same for every menu, card,
 * button and key that offers them: a disabled Open in System Browser says which machine alone
 * reaches the address, and a row names the page key that runs it.
 */
export function useWebPageCommands({
	actionRuntime,
	machineMarks,
	openExternal,
	peek,
	platform,
	projectWorkspaceRuntime,
	reportActionOutcome,
	scope,
	webPages,
}: UseWebPageCommandsOptions): WorkbenchWebPageCommands {
	const intl = useOrchbeeIntl();
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<WorkbenchActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	const page = useMemoizedFn(
		(contentId: string) =>
			findWorkbenchWebPage(projectWorkspaceRuntime, contentId)?.content ??
			peek?.page(contentId) ??
			null,
	);
	React.useEffect(() => {
		const registrations = registerWebPageActions({
			clipboard: { writeText: (text) => navigator.clipboard.writeText(text) },
			openExternal,
			page,
			scope,
			typedRuntime,
			webPages,
		});
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [openExternal, page, scope, typedRuntime, webPages]);
	/** The name of the machine a page runs on, as its mark writes it. */
	const machineName = (contentId: string): string => {
		const marked = machineMarks?.pages[contentId]?.name;
		if (marked !== undefined) return marked;
		const machine = peek?.page(contentId)?.machine;
		return machine === undefined
			? ''
			: (machineMarks?.machines[machine]?.name ?? machine.slice(0, 8));
	};
	/** One action's row from `source`; null while the action is hidden. */
	const row = useMemoizedFn(
		(
			actionId: WebPageAddressActionId | WebPageCommandActionId,
			contentId: string,
			source: ActionInvocationSource,
			look: WebPageRowLook,
		): WorkbenchActionMenuCommand | null => {
			const input = { contentId };
			const invocation = { scope, source };
			const resolved = typedRuntime.resolveAction(actionId, input, invocation);
			if (resolved === null || resolved.availability.kind === 'hidden') return null;
			const disabled = resolved.availability.kind === 'disabled';
			return {
				detail: disabled ? look.detail : undefined,
				disabled,
				icon: look.icon,
				id: actionId,
				kind: 'command',
				label: intl.formatMessage(look.label),
				onSelect: () => {
					reportActionOutcome(source, () => typedRuntime.execute(actionId, input, invocation));
				},
				shortcut: look.shortcut,
			};
		},
	);
	const addressRows = useMemoizedFn(
		(contentId: string, source: ActionInvocationSource): readonly WorkbenchActionMenuCommand[] =>
			[
				row(WORKBENCH_ACTION_IDS.openWebPageInSystemBrowser, contentId, source, {
					detail: intl.formatMessage(webPageMessages.openInSystemBrowserOnlyOn, {
						machine: machineName(contentId),
					}),
					icon: 'link-external',
					label: webPageMessages.openInSystemBrowser,
				}),
				row(WORKBENCH_ACTION_IDS.copyWebPageUrl, contentId, source, {
					icon: 'copy',
					label: webPageMessages.copyUrl,
				}),
			].filter((each) => each !== null),
	);
	const commandRow = useMemoizedFn(
		(command: WorkbenchWebPageCommand, contentId: string, source: ActionInvocationSource) => {
			const { actionId, ...look } = COMMAND_ROWS[command];
			return row(actionId, contentId, source, {
				...look,
				shortcut: webPageKeyLabel(command, platform) ?? undefined,
			});
		},
	);
	const run = useMemoizedFn(
		(command: WorkbenchWebPageCommand, contentId: string, source: ActionInvocationSource) => {
			const { actionId } = COMMAND_ROWS[command];
			const input = { contentId };
			const invocation = { scope, source };
			if (
				typedRuntime.resolveAction(actionId, input, invocation)?.availability.kind !== 'enabled'
			) {
				return false;
			}
			reportActionOutcome(source, () => typedRuntime.execute(actionId, input, invocation));
			return true;
		},
	);
	return React.useMemo(
		() => ({ addressRows, row: commandRow, run }),
		[addressRows, commandRow, run],
	);
}
