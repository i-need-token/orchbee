import {
	createTypedActionRuntime,
	type ActionInvocationSource,
	type ActionRuntime,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import * as React from 'react';

import { listWorkspaceAreaContexts } from '../../project-workspace';
import { WORKBENCH_ACTION_IDS, type WorkbenchActionCatalog } from '../actions/workbench-action-ids';
import {
	collectPanelLeaves,
	panelContentTitle,
	webPageAddress,
} from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchAuthorityNoticeView } from '../hooks/useWorkbenchAuthorityNotice';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchWebContentProfileChoice,
	WorkbenchWebContents,
} from '../types/workbench-web-contents';
import type {
	WorkbenchWebPageLogins,
	WorkbenchWebPageProfileRefusal,
	WorkbenchWebPageProfileUser,
	WorkbenchWebPageProfiles,
	WorkbenchWebPages,
} from '../types/workbench-web-pages';
import { findWorkbenchWebPage } from './findWorkbenchWebPage';
import { registerBrowserProfileSignInsActions } from './registerBrowserProfileSignInsActions';
import { registerWebPageProfileActions } from './registerWebPageProfileActions';

interface UseWebPageProfilesOptions {
	readonly actionRuntime: ActionRuntime;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly reportActionOutcome: WorkbenchAuthorityNoticeView['reportActionOutcome'];
	/** The Workbench's scope, where the profile Actions are registered and run. */
	readonly scope: ActionScope;
	/** The Session's commands on pages; absent where it serves none. */
	readonly webContents: WorkbenchWebContents | undefined;
	/** Desktop's pages, which keep each profile's sign-ins; absent where the window runs none. */
	readonly webPages: WorkbenchWebPages | undefined;
}

/** A question names this many pages and counts the rest, as a Tab close's question names Tabs. */
const NAMED_PAGES = 3;

/**
 * Registers the Session's browser profile Actions in the window and gives what a page's Profile menu
 * runs, which says by itself what a change or a deletion could not do. A new profile's refusal is the
 * menu's to say, beside the name it refused. Where the window runs pages, a profile's sign-ins clear
 * on this computer after a question, and a second one when pages ask before they are left.
 */
export function useWebPageProfiles({
	actionRuntime,
	projectWorkspaceRuntime,
	reportActionOutcome,
	scope,
	webContents,
	webPages,
}: UseWebPageProfilesOptions): WorkbenchWebPageProfiles | undefined {
	const intl = useOrchbeeIntl();
	const typedRuntime = React.useMemo(
		() => createTypedActionRuntime<WorkbenchActionCatalog>(actionRuntime),
		[actionRuntime],
	);
	React.useEffect(() => {
		if (webContents === undefined) return undefined;
		const registrations = registerWebPageProfileActions({
			projectWorkspaceRuntime,
			scope,
			typedRuntime,
			webContents,
		});
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [projectWorkspaceRuntime, scope, typedRuntime, webContents]);
	const profileName = useMemoizedFn((profile: WorkbenchWebPageLogins): string | null => {
		if (profile.kind === 'default') return intl.formatMessage(webPageMessages.profileDefault);
		const listed = webContents?.profiles
			.getSnapshot()
			.find((each) => each.profileId === profile.profileId);
		return listed === undefined ? null : listed.name;
	});
	// A page goes by its Tab's name where the window shows it, else by what Desktop runs it at.
	const pagesNamed = useMemoizedFn((contentIds: readonly string[]): string => {
		const names = contentIds.flatMap((contentId) => {
			const place = findWorkbenchWebPage(projectWorkspaceRuntime, contentId);
			if (place !== null) return [panelContentTitle(place.content)];
			const running = webPages?.getSnapshot().pages.get(contentId);
			if (running === undefined) return [];
			if (running.title !== '') return [running.title];
			return running.url === null ? [] : [webPageAddress(running.url)];
		});
		if (names.length === 0) {
			return intl.formatMessage(webPageMessages.profileClearLeaveUnnamed, {
				count: contentIds.length,
			});
		}
		const named = names.slice(0, NAMED_PAGES);
		return intl.formatMessage(webPageMessages.profileClearLeavePages, {
			more: contentIds.length - named.length,
			names: named.join(', '),
		});
	});
	React.useEffect(() => {
		if (webContents === undefined || webPages === undefined) return undefined;
		const registrations = registerBrowserProfileSignInsActions({
			pagesNamed,
			profileName,
			reportActionOutcome,
			scope,
			typedRuntime,
			webPages,
		});
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [pagesNamed, profileName, reportActionOutcome, scope, typedRuntime, webContents, webPages]);
	const choose = useMemoizedFn(
		(
			contentId: string,
			profile: WorkbenchWebContentProfileChoice,
			source: ActionInvocationSource,
		): void => {
			reportActionOutcome(
				source,
				() =>
					typedRuntime.execute(
						WORKBENCH_ACTION_IDS.setWebPageProfile,
						{ contentId, profile },
						{ scope, source },
					),
				webPageMessages.profileChangeFailed,
			);
		},
	);
	const create = useMemoizedFn(
		async (
			contentId: string,
			name: string,
			source: ActionInvocationSource,
		): Promise<WorkbenchWebPageProfileRefusal | null> => {
			const result = await typedRuntime.execute(
				WORKBENCH_ACTION_IDS.createBrowserProfile,
				{ name },
				{ scope, source },
			).completion;
			if (result.kind === 'blocked' && result.code === 'profile-name-taken') return 'taken';
			if (result.kind !== 'completed' || result.value === undefined) return 'failed';
			choose(contentId, { kind: 'named', profileId: result.value }, source);
			return null;
		},
	);
	const remove = useMemoizedFn((profileId: string, source: ActionInvocationSource): void => {
		reportActionOutcome(
			source,
			() =>
				typedRuntime.execute(
					WORKBENCH_ACTION_IDS.deleteBrowserProfile,
					{ profileId },
					{ scope, source },
				),
			webPageMessages.profileDeleteFailed,
		);
	});
	const clearSignIns = useMemoizedFn(
		(profile: WorkbenchWebPageLogins, source: ActionInvocationSource): void => {
			reportActionOutcome(
				source,
				() =>
					typedRuntime.execute(
						WORKBENCH_ACTION_IDS.clearBrowserProfileSignIns,
						{ profile },
						{ scope, source },
					),
				webPageMessages.profileClearFailed,
			);
		},
	);
	const users = useMemoizedFn((profileId: string): readonly WorkbenchWebPageProfileUser[] =>
		projectWorkspaceRuntime.getSnapshot().workspaces.flatMap((workspace) =>
			listWorkspaceAreaContexts(workspace).flatMap((terminalContextId) =>
				(
					projectWorkspaceRuntime
						.getTerminalContext(terminalContextId)
						?.panelWorkspaceStore.getSnapshot().tabs ?? []
				).flatMap((tab) =>
					collectPanelLeaves(tab.root).flatMap(({ content }) =>
						content.kind === 'web' &&
						content.profile.kind === 'named' &&
						content.profile.profileId === profileId
							? [
									{
										contentId: content.contentId,
										title: panelContentTitle(content),
										workspace: workspace.name,
									},
								]
							: [],
					),
				),
			),
		),
	);
	return React.useMemo(
		() =>
			webContents === undefined
				? undefined
				: {
						catalog: webContents.profiles,
						choose,
						clearSignIns: webPages === undefined ? undefined : clearSignIns,
						create,
						remove,
						users,
					},
		[choose, clearSignIns, create, remove, users, webContents, webPages],
	);
}
