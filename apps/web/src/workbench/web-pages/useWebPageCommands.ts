import { createTypedActionRuntime, type ActionRuntime, type ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import * as React from 'react';

import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../actions/workbench-action-ids';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type { WorkbenchActionMenuCommand } from '../types/workbench-action-menu';
import type { WorkbenchMachineMarks } from '../types/workbench-other-machines';
import type { WorkbenchWebPageMenu } from '../types/workbench-web-pages';
import { findWorkbenchWebPage } from './findWorkbenchWebPage';
import { registerWebPageActions } from './registerWebPageActions';

interface UseWebPageCommandsOptions {
	readonly actionRuntime: ActionRuntime;
	readonly machineMarks: WorkbenchMachineMarks | undefined;
	readonly openExternal: ((url: string) => void) | undefined;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The Workbench's scope, where the commands are registered and run. */
	readonly scope: ActionScope;
}

type WebPageActionId =
	| typeof WORKBENCH_ACTION_IDS.copyWebPageUrl
	| typeof WORKBENCH_ACTION_IDS.openWebPageInSystemBrowser;

/**
 * Registers a page's commands on its address in the window, and gives the rows that run them, the
 * same for every menu and card that offers them: a disabled Open in System Browser says which
 * machine alone reaches the address.
 */
export function useWebPageCommands({
	actionRuntime,
	machineMarks,
	openExternal,
	projectWorkspaceRuntime,
	reportActionOutcome,
	scope,
}: UseWebPageCommandsOptions): WorkbenchWebPageMenu {
	const intl = useOrchbeeIntl();
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<WorkbenchActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	const page = useMemoizedFn(
		(contentId: string) =>
			findWorkbenchWebPage(projectWorkspaceRuntime, contentId)?.content ?? null,
	);
	React.useEffect(() => {
		const registrations = registerWebPageActions({
			clipboard: { writeText: (text) => navigator.clipboard.writeText(text) },
			openExternal,
			page,
			scope,
			typedRuntime,
		});
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [openExternal, page, scope, typedRuntime]);
	return useMemoizedFn((contentId, source) => {
		const row = (
			actionId: WebPageActionId,
			icon: WorkbenchActionMenuCommand['icon'],
			label: (typeof webPageMessages)[keyof typeof webPageMessages],
			detail?: string,
		): readonly WorkbenchActionMenuCommand[] => {
			const input = { contentId };
			const invocation = { scope, source };
			const resolved = typedRuntime.resolveAction(actionId, input, invocation);
			if (resolved === null || resolved.availability.kind === 'hidden') return [];
			const disabled = resolved.availability.kind === 'disabled';
			return [
				{
					detail: disabled ? detail : undefined,
					disabled,
					icon,
					id: actionId,
					kind: 'command',
					label: intl.formatMessage(label),
					onSelect: () => {
						reportActionOutcome(source, () => typedRuntime.execute(actionId, input, invocation));
					},
				},
			];
		};
		return [
			...row(
				WORKBENCH_ACTION_IDS.openWebPageInSystemBrowser,
				'link-external',
				webPageMessages.openInSystemBrowser,
				intl.formatMessage(webPageMessages.openInSystemBrowserOnlyOn, {
					machine: machineMarks?.pages[contentId]?.name ?? '',
				}),
			),
			...row(WORKBENCH_ACTION_IDS.copyWebPageUrl, 'copy', webPageMessages.copyUrl),
		];
	});
}
