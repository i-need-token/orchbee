import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionResult,
	type ActionScope,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { webPageMessages } from '@orchbee/i18n';

import {
	WORKBENCH_ACTION_IDS,
	workbenchBrowserProfileCreateInput,
	workbenchBrowserProfileInput,
	workbenchWebPageProfileInput,
	type WorkbenchActionCatalog,
} from '../actions/workbench-action-ids';
import type { PanelWebProfile } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchWebContentProfileChoice,
	WorkbenchWebContents,
} from '../types/workbench-web-contents';
import { findWorkbenchWebPage } from './findWorkbenchWebPage';
import { movePageConfirmingLeave } from './movePageConfirmingLeave';

interface RegisterWebPageProfileActionsOptions {
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	readonly scope: ActionScope;
	readonly typedRuntime: TypedActionRuntime<WorkbenchActionCatalog>;
	readonly webContents: WorkbenchWebContents;
}

const CATEGORY = { id: 'web-page', title: webPageMessages.category };
const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };
/** The page or the profile is gone. */
const SCOPE_CHANGED: ActionResult<never> = { code: 'scope-changed', kind: 'blocked' };
const UNCHANGED: ActionResult<never> = { kind: 'unchanged' };

/**
 * The Session's browser profiles as Actions. A page takes another profile by opening its address
 * again in a new instance, asking nothing, as a change of machine does; a Temporary profile asked
 * for without an instance is a new blank one every time. A named profile is added under a name the
 * Session checks, and one no page uses is deleted in two steps, Desktop finishing once it cleared the
 * profile's sign-ins on every machine; asked again while that is unfinished, Desktop clears them
 * again.
 */
export function registerWebPageProfileActions({
	projectWorkspaceRuntime,
	scope,
	typedRuntime,
	webContents,
}: RegisterWebPageProfileActionsOptions): readonly ActionDisposable[] {
	const listed = (profileId: string): boolean =>
		webContents.profiles.getSnapshot().some((profile) => profile.profileId === profileId);
	return [
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				// The changes of one page run one at a time, in the order chosen.
				execution: {
					concurrency: 'serialize',
					concurrencyKey: (input) => input.contentId,
					mode: 'foreground',
				},
				getAvailability: (_context, input) =>
					findWorkbenchWebPage(projectWorkspaceRuntime, input.contentId) === null
						? HIDDEN
						: ENABLED,
				handler: {
					execute: (context, { contentId, profile }) => {
						const page = findWorkbenchWebPage(projectWorkspaceRuntime, contentId);
						if (page === null) return SCOPE_CHANGED;
						if (sameProfile(page.content.profile, profile)) return UNCHANGED;
						return movePageConfirmingLeave(
							projectWorkspaceRuntime,
							webContents,
							contentId,
							context.signal,
							(leaveConfirmed) =>
								webContents.setProfile(context, { contentId, leaveConfirmed, profile }),
						);
					},
				},
				id: WORKBENCH_ACTION_IDS.setWebPageProfile,
				input: workbenchWebPageProfileInput,
				title: webPageMessages.profileMenu,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				// Each name is checked against what the creations before it added.
				execution: {
					concurrency: 'serialize',
					concurrencyKey: () => WORKBENCH_ACTION_IDS.createBrowserProfile,
					mode: 'foreground',
				},
				getAvailability: () => ENABLED,
				handler: { execute: (context, { name }) => webContents.createProfile(context, { name }) },
				id: WORKBENCH_ACTION_IDS.createBrowserProfile,
				input: workbenchBrowserProfileCreateInput,
				title: webPageMessages.profileNew,
			}),
		),
		typedRuntime.register(
			scope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'serialize',
					concurrencyKey: (input) => input.profileId,
					mode: 'foreground',
				},
				getAvailability: (_context, input) => (listed(input.profileId) ? ENABLED : HIDDEN),
				handler: {
					execute: (context, { profileId }) =>
						listed(profileId) ? webContents.deleteProfile(context, { profileId }) : SCOPE_CHANGED,
				},
				id: WORKBENCH_ACTION_IDS.deleteBrowserProfile,
				input: workbenchBrowserProfileInput,
				title: webPageMessages.profileDeleteConfirm,
			}),
		),
	];
}

/** Whether a page already uses the profile asked for; a new Temporary one is never the one it uses. */
function sameProfile(current: PanelWebProfile, asked: WorkbenchWebContentProfileChoice): boolean {
	switch (asked.kind) {
		case 'default':
			return current.kind === 'default';
		case 'named':
			return current.kind === 'named' && current.profileId === asked.profileId;
		case 'temporary':
			return current.kind === 'temporary' && current.temporaryId === asked.temporaryId;
	}
}
