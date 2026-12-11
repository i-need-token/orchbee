import {
	createTypedActionRuntime,
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionDisposable,
	type ActionResult,
	type ActionRuntime,
	type ActionScope,
	type ActionSignature,
} from '@orchbee/actions';
import { fileTimelineMessages } from '@orchbee/i18n';

import {
	fileOverlayLocalHistoryInput,
	type FileOverlayLocalHistoryInput,
} from '../../file-overlay';
import type { FileSessionHold, FileWorkspaceSession } from '../../file-session';
import type { LocalHistoryCommands } from '../local-history/LocalHistoryCommands';
import { LOCAL_HISTORY_ACTION_IDS } from './local-history-action-ids';
import { LOCAL_HISTORY_CATEGORY } from './timeline-category';

interface LocalHistoryActionCatalog {
	readonly [LOCAL_HISTORY_ACTION_IDS.findEntry]: ActionSignature<void>;
	readonly [LOCAL_HISTORY_ACTION_IDS.restore]: ActionSignature<FileOverlayLocalHistoryInput>;
}

interface LocalHistoryActionsOptions {
	readonly commands: LocalHistoryCommands;
	/**
	 * Holds the session of a Workspace's files, or with `terminal` of that terminal's, while a command
	 * runs.
	 */
	readonly hold: (workspaceId: string, terminal: string | null) => FileSessionHold;
	/** The Workspace shown; null without one. */
	readonly workspaceId: () => string | null;
}

// Each asks first, and one question at a time is enough.
const EXECUTION = {
	concurrency: 'reject-duplicate',
	concurrencyKey: () => 'local-history',
	mode: 'foreground',
} as const;

const ENABLED: ActionAvailability = { kind: 'enabled' };
const HIDDEN: ActionAvailability = { kind: 'hidden' };

/**
 * Registers local history's commands of the whole window, which keeps local history: Find Entry to
 * Restore, and Restore Contents, which the timeline's menu and the title of a tab that shows an entry
 * both run.
 */
export function registerLocalHistoryActions(
	runtime: ActionRuntime,
	scope: ActionScope,
	{ commands, hold, workspaceId: shownWorkspaceId }: LocalHistoryActionsOptions,
): ActionDisposable {
	const typedRuntime = createTypedActionRuntime<LocalHistoryActionCatalog>(runtime);
	const withSession = async (
		workspaceId: string,
		terminal: string | null,
		run: (session: FileWorkspaceSession) => Promise<ActionResult<void>>,
	): Promise<ActionResult<void>> => {
		const held = hold(workspaceId, terminal);
		try {
			return await run(held.session);
		} finally {
			held.release();
		}
	};
	const registrations = [
		// VS Code parity: workbench.action.localHistory.restoreViaPicker.
		typedRuntime.register(
			scope,
			defineAction({
				category: LOCAL_HISTORY_CATEGORY,
				execution: EXECUTION,
				getAvailability: () => (shownWorkspaceId() === null ? HIDDEN : ENABLED),
				handler: {
					execute: async (context) => {
						const workspaceId = shownWorkspaceId();
						if (workspaceId === null) return { code: 'no-workspace', kind: 'blocked' };
						return withSession(workspaceId, null, (session) =>
							commands.findEntry(session, context),
						);
					},
				},
				id: LOCAL_HISTORY_ACTION_IDS.findEntry,
				input: noActionInput,
				title: fileTimelineMessages.findEntryCommand,
			}),
		),
		// VS Code parity: workbench.action.localHistory.restoreViaEditor, and
		// workbench.action.localHistory.restore of a timeline's item.
		typedRuntime.register(
			scope,
			defineAction({
				category: LOCAL_HISTORY_CATEGORY,
				execution: EXECUTION,
				getAvailability: () => ENABLED,
				getDiscoveryAvailability: () => HIDDEN,
				handler: {
					execute: (context, { entry, resource, terminal, workspaceId }) =>
						withSession(workspaceId, terminal ?? null, (session) =>
							commands.restore(session, { entry, resource }, context),
						),
				},
				id: LOCAL_HISTORY_ACTION_IDS.restore,
				input: fileOverlayLocalHistoryInput,
				title: fileTimelineMessages.restore,
			}),
		),
	];
	return {
		dispose: () => {
			for (const registration of registrations) registration.dispose();
		},
	};
}
