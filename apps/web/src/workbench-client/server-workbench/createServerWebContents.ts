import type { WorkbenchSnapshot } from '@orchbee/workbench-client-protocol';

import type {
	WorkbenchBrowserProfile,
	WorkbenchBrowserProfiles,
	WorkbenchWebContentOpened,
	WorkbenchWebContents,
} from '../../workbench';

import { handOverServerWorkbenchAction } from './handOverServerWorkbenchAction';
import { readServerWorkbenchAction } from './readServerWorkbenchAction';
import type { ServerPagesConfirmingLeave } from './ServerPagesConfirmingLeave';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';
import { serverWorkbenchResult } from './serverWorkbenchResult';
import { submitServerMachineChange } from './submitServerMachineChange';

type ServerBrowserProfiles = WorkbenchSnapshot['navigation']['browserProfiles'];

/** The member of the request that carries an address: a file's has its own. */
function addressMember(url: string) {
	return url.startsWith('file:') ? { fileUrl: url } : { url };
}

/**
 * The Session's commands on web pages, said to the Server as `content.web.*`, and on its browser
 * profiles, as `browser-profile.*`, whose catalog each snapshot publishes.
 */
export function createServerWebContents(
	session: Pick<ServerWorkbenchSession, 'snapshot' | 'submit' | 'subscribe'>,
	pagesConfirmingLeave: Pick<ServerPagesConfirmingLeave, 'watch'>,
	opensFiles: boolean,
): WorkbenchWebContents {
	return {
		createProfile: async (context, { name }) =>
			serverWorkbenchResult<string>(
				context,
				await session.submit(() =>
					handOverServerWorkbenchAction(
						context,
						readServerWorkbenchAction({ kind: 'browser-profile.create', name }),
					),
				),
				(outcome) =>
					outcome.kind === 'browser-profile-created'
						? { kind: 'completed', value: outcome.profileId }
						: { failure: { code: 'unexpected-outcome' }, kind: 'failed' },
			),
		deleteProfile: async (context, { profileId }) =>
			serverWorkbenchResult<void>(
				context,
				await session.submit(() =>
					handOverServerWorkbenchAction(
						context,
						readServerWorkbenchAction({ kind: 'browser-profile.delete', profileId }),
					),
				),
				(outcome) =>
					outcome.kind === 'browser-profile-deleting' || outcome.kind === 'browser-profile-deleted'
						? { kind: 'completed' }
						: { failure: { code: 'unexpected-outcome' }, kind: 'failed' },
			),
		open: async (context, { destination, machine, opener, profile, url, workspaceId }) =>
			serverWorkbenchResult<WorkbenchWebContentOpened>(
				context,
				await session.submit(() =>
					handOverServerWorkbenchAction(
						context,
						readServerWorkbenchAction({
							destination,
							kind: 'content.web.open',
							machine,
							profile,
							workspaceId,
							...(opener === undefined ? {} : { opener }),
							...(url === undefined ? {} : addressMember(url)),
						}),
					),
				),
				(outcome) =>
					outcome.kind === 'web-content-opened'
						? {
								kind: 'completed',
								value: {
									contentId: outcome.contentId,
									existing: outcome.existing === true,
									panelId: outcome.panelId,
									tabId: outcome.tabId,
									terminalContextId: outcome.terminalContextId,
								},
							}
						: { failure: { code: 'unexpected-outcome' }, kind: 'failed' },
			),
		opensFiles,
		profiles: serverBrowserProfiles(session),
		setMachine: async (context, { contentId, leaveConfirmed, machine }) =>
			serverWorkbenchResult<void>(
				context,
				await submitServerMachineChange(session, () =>
					handOverServerWorkbenchAction(
						context,
						readServerWorkbenchAction({
							contentId,
							kind: 'content.web.set-machine',
							machine,
							...(leaveConfirmed === true ? { leaveConfirmed } : {}),
						}),
					),
				),
				(outcome) =>
					outcome.kind === 'web-content-updated'
						? { kind: 'completed' }
						: { failure: { code: 'unexpected-outcome' }, kind: 'failed' },
			),
		setProfile: async (context, { contentId, leaveConfirmed, profile }) =>
			serverWorkbenchResult<void>(
				context,
				await session.submit(() =>
					handOverServerWorkbenchAction(
						context,
						readServerWorkbenchAction({
							contentId,
							kind: 'content.web.set-profile',
							profile,
							...(leaveConfirmed === true ? { leaveConfirmed } : {}),
						}),
					),
				),
				(outcome) =>
					outcome.kind === 'web-content-updated'
						? { kind: 'completed' }
						: { failure: { code: 'unexpected-outcome' }, kind: 'failed' },
			),
		watchPagesConfirmingLeave: pagesConfirmingLeave.watch,
	};
}

/** The catalog as the snapshot shown publishes it, the same list until a snapshot changes it. */
function serverBrowserProfiles(
	session: Pick<ServerWorkbenchSession, 'snapshot' | 'subscribe'>,
): WorkbenchBrowserProfiles {
	let read: ServerBrowserProfiles | null = null;
	let profiles: readonly WorkbenchBrowserProfile[] = [];
	return {
		getSnapshot: () => {
			const published = session.snapshot.navigation.browserProfiles;
			if (published !== read) {
				read = published;
				profiles = (published ?? []).map(({ deleting, name, profileId }) => ({
					deleting: deleting === true,
					name,
					profileId,
				}));
			}
			return profiles;
		},
		subscribe: (listener) => session.subscribe(() => listener()),
	};
}
