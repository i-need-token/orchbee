import {
	defineAction,
	noActionInput,
	type ActionAvailability,
	type ActionExecutionContext,
	type ActionResult,
	type ActionScope,
} from '@orchbee/actions';
import { fileExplorerMessages, fileOverlayMessages } from '@orchbee/i18n';
import * as React from 'react';

import type { ExplorerAsk } from '../../file-explorer';
import { FILE_EXPLORER_ACTION_IDS } from '../../file-explorer-actions';
import type { FileSessionRegistry, FileWorkspaceSession } from '../../file-session';
import { WORKBENCH_ACTION_IDS } from '../actions/workbench-action-ids';
import type { WorkbenchFileOverlayView } from './useWorkbenchFileOverlay';

const FILE_CATEGORY = { id: 'file', title: fileOverlayMessages.categoryFile };

interface UseWorkbenchExplorerCreateOptions {
	readonly actionScope: ActionScope;
	/** Shows the Explorer, which the ask then reaches. */
	readonly askExplorer: (ask: ExplorerAsk) => void;
	readonly fileOverlay: Pick<WorkbenchFileOverlayView, 'typedRuntime'>;
	/** The session the File Bar holds; null while it holds none. */
	readonly session: FileWorkspaceSession | null;
	/** The Client's file sessions; null without a file backend. */
	readonly sessions: FileSessionRegistry | null;
	readonly workspaceId: string | null;
}

/**
 * VS Code's New File and New Folder for the shown Workspace, as Action search offers them whatever
 * the File Bar shows: they show the Explorer, which names the new item in its tree. Where there is no
 * directory to create one in, New File opens an untitled file, as VS Code's does without a folder.
 */
export function useWorkbenchExplorerCreate({
	actionScope,
	askExplorer,
	fileOverlay: { typedRuntime },
	session,
	sessions,
	workspaceId,
}: UseWorkbenchExplorerCreateOptions): void {
	const offered = sessions !== null && workspaceId !== null;
	const editable = session === null || session.capabilities.has('files-edit');
	React.useEffect(() => {
		if (!offered) return undefined;
		const openUntitled = (): void => {
			typedRuntime.execute(WORKBENCH_ACTION_IDS.newUntitledFileOverlayTab, undefined, {
				scope: actionScope,
				source: 'command-surface',
			});
		};
		const create = (directory: boolean) => ({
			execute: (context: ActionExecutionContext): ActionResult<void> => {
				context.markCommitted();
				const withoutFolder = directory ? () => undefined : openUntitled;
				askExplorer({ directory, kind: 'create', withoutFolder });
				return { kind: 'completed' };
			},
		});
		const execution = {
			concurrency: 'parallel',
			concurrencyKey: () => 'file-explorer',
			mode: 'foreground',
		} as const;
		const getAvailability = (): ActionAvailability =>
			editable ? { kind: 'enabled' } : { kind: 'disabled' };
		const registrations = [
			typedRuntime.register(
				actionScope,
				defineAction({
					category: FILE_CATEGORY,
					execution,
					getAvailability,
					handler: create(false),
					// VS Code parity: explorer.newFile.
					id: FILE_EXPLORER_ACTION_IDS.newFile,
					input: noActionInput,
					title: fileExplorerMessages.newFile,
				}),
			),
			typedRuntime.register(
				actionScope,
				defineAction({
					category: FILE_CATEGORY,
					execution,
					getAvailability,
					handler: create(true),
					// VS Code parity: explorer.newFolder.
					id: FILE_EXPLORER_ACTION_IDS.newFolder,
					input: noActionInput,
					title: fileExplorerMessages.newFolder,
				}),
			),
		];
		return () => {
			for (const registration of registrations) registration.dispose();
		};
	}, [actionScope, askExplorer, editable, offered, typedRuntime]);
}
