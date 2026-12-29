import {
	defineAction,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
} from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { workbenchMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { FileSessionRegistry } from '../../file-session';
import type { WorkbenchWorkspace } from '../../project-workspace';
import type { UserSettingsControl } from '../../user-settings';
import {
	WORKBENCH_ACTION_IDS,
	workbenchSettingsFileOpenInput,
	type WorkbenchSettingsFilePlace,
} from '../actions/workbench-action-ids';
import { getDisplayedTerminal } from '../components/workbench-panel-workspace/model/panel-workspace-state';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import { openSettingsFile, type SettingsFileSource } from './openSettingsFile';
import { THIS_COMPUTER } from './this-computer';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';
import type { WorkbenchShowIn } from './useWorkbenchShowIn';
import { workspacePanels } from './workbench-file-content-places';

interface UseWorkbenchSettingsFileOptions {
	/** The Workbench's own scope, where the file overlay's open Action resolves. */
	readonly actionScope: ActionScope;
	readonly fileOverlay: Pick<WorkbenchFileOverlayView, 'openFile' | 'typedRuntime'>;
	/** The machine that holds a Workspace's files, or that runs a terminal, given by its Presentation. */
	readonly machineOf: (id: string) => string;
	readonly projectWorkspaceRuntime: WorkbenchProjectWorkspaceRuntime;
	/** The scope that Settings, beside the Workbench, reaches as well. */
	readonly registrationScope: ActionScope;
	/** The Client's file sessions; without them no file opens. */
	readonly sessions: FileSessionRegistry | null;
	readonly showIn: WorkbenchShowIn;
	readonly userSettings: UserSettingsControl | undefined;
	/** The active Workspace, whose overlay shows the file; null outside a Workspace. */
	readonly workspaceId: string | null;
	readonly workspaces: readonly WorkbenchWorkspace[];
}

const CATEGORY = { id: 'navigation', title: workbenchMessages.actionCategoryNavigation };

/**
 * Open Settings File, which Settings and Search run. The file is on this computer, whatever machine
 * the shown Workspace runs on, so it opens through that Workspace's files where they are this
 * computer's, and through those of one of its terminals here where they are not. Where neither
 * reaches it, the first Workspace on this computer shows with it; without one no surface offers it.
 */
export function useWorkbenchSettingsFile({
	actionScope,
	fileOverlay: { openFile, typedRuntime },
	machineOf,
	projectWorkspaceRuntime,
	registrationScope,
	sessions,
	showIn,
	userSettings,
	workspaceId,
	workspaces,
}: UseWorkbenchSettingsFileOptions): void {
	const source = useMemoizedFn((): SettingsFileSource | null => {
		const path = userSettings?.getSnapshot().snapshot?.filePath ?? null;
		if (path === null || sessions === null || workspaceId === null) return null;
		const here = (id: string): boolean => machineOf(id) === THIS_COMPUTER;
		if (here(workspaceId)) return { path, terminal: null, workspaceId };
		const workspace = workspaces.find(({ id }) => id === workspaceId);
		if (workspace !== undefined && sessions.capabilities.has('files-terminal')) {
			for (const { panel } of workspacePanels(projectWorkspaceRuntime, workspace)) {
				const terminal = getDisplayedTerminal(panel)?.presentationId;
				if (terminal !== undefined && here(terminal)) return { path, terminal, workspaceId };
			}
		}
		const other = workspaces.find(({ id }) => here(id));
		return other === undefined ? null : { path, terminal: null, workspaceId: other.id };
	});
	const open = useMemoizedFn(
		async (
			context: ActionExecutionContext,
			place: WorkbenchSettingsFilePlace | undefined,
		): Promise<ActionResult<void>> => {
			const from = source();
			if (from === null || sessions === null) return { code: 'scope-changed', kind: 'blocked' };
			context.markCommitted();
			if (from.workspaceId !== workspaceId) {
				showIn(from.workspaceId, () => {
					typedRuntime.execute(WORKBENCH_ACTION_IDS.openSettingsFile, place, {
						scope: registrationScope,
						source: 'programmatic',
					});
				});
				return { kind: 'completed' };
			}
			return openSettingsFile({ actionScope, openFile, sessions }, from, place, context.signal);
		},
	);
	const offered = sessions !== null && userSettings !== undefined;
	React.useEffect(() => {
		if (!offered) return undefined;
		const registration = typedRuntime.register(
			registrationScope,
			defineAction({
				category: CATEGORY,
				execution: {
					concurrency: 'reject-duplicate',
					concurrencyKey: () => 'settings-file',
					mode: 'foreground',
				},
				getAvailability: () => ({ kind: source() === null ? 'hidden' : 'enabled' }),
				handler: { execute: open },
				id: WORKBENCH_ACTION_IDS.openSettingsFile,
				input: workbenchSettingsFileOpenInput,
				title: workbenchMessages.settingsFileOpen,
			}),
		);
		return () => registration.dispose();
	}, [offered, open, registrationScope, source, typedRuntime]);
}
