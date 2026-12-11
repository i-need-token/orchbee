import type { ActionScope } from '@orchbee/actions';
import { useMemoizedFn } from '@orchbee/foundation/react';

import type { FileOverlayOpenFile } from '../../file-overlay';
import type { FileSessionRegistry } from '../../file-session';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchPanelTerminal } from '../types/workbench-focused-panel';
import type {
	WorkbenchPanelTerminalFileOpener,
	WorkbenchTerminalFileOpenResult,
	WorkbenchTerminalFileTarget,
} from '../types/workbench-terminal-surface';

interface UseWorkbenchTerminalFileLinksOptions {
	/** The Workbench's own scope, where the file overlay's open Action resolves. */
	readonly actionScope: ActionScope;
	/** Opens a file in the shown Workspace's overlay. */
	readonly openFile: FileOverlayOpenFile;
	/** The machine that holds a Workspace's files, or that runs a terminal, given by its Presentation. */
	readonly machineOf: (id: string) => string;
	/** The Client's file sessions, which state a link's path; without them no link opens a file. */
	readonly sessions: FileSessionRegistry | null;
	/** Where the terminal a Panel shows stands; absent where nothing reads it. */
	readonly terminalDirectory: WorkbenchAuthority['terminalDirectory'];
	/** The active Workspace, whose terminals the terminal area shows; null outside a Workspace. */
	readonly workspaceId: string | null;
}

const CANCELLED: WorkbenchTerminalFileOpenResult = { kind: 'cancelled' };

function failed(code: string): WorkbenchTerminalFileOpenResult {
	return { code, kind: 'failed', retryable: false };
}

/**
 * Terminal file links in a window that offers the File Bar: a followed link's file opens in the file
 * overlay, as `openTerminalFileLink` does it, from the files of the machine that runs the terminal.
 * That code loads as its own chunk the first time a link is followed, and a chunk that fails to load
 * fails the link as a file that cannot open does.
 */
export function useWorkbenchTerminalFileLinks({
	actionScope,
	machineOf,
	openFile,
	sessions,
	terminalDirectory,
	workspaceId,
}: UseWorkbenchTerminalFileLinksOptions): WorkbenchPanelTerminalFileOpener | undefined {
	const open = useMemoizedFn(
		async (
			terminal: WorkbenchPanelTerminal,
			target: WorkbenchTerminalFileTarget,
			signal: AbortSignal,
		): Promise<WorkbenchTerminalFileOpenResult> => {
			// A link is followed in a shown terminal, which the active Workspace holds.
			if (sessions === null || workspaceId === null) return failed('no-workspace');
			// A terminal that runs on another machine than its Workspace's names that machine's files,
			// which a session of its own reads, where the Session can name terminals.
			const elsewhere =
				sessions.capabilities.has('files-terminal') &&
				machineOf(terminal.presentationId) !== machineOf(workspaceId);
			const link = {
				actionScope,
				openFile,
				sessions,
				terminal: elsewhere ? terminal.presentationId : null,
				terminalDirectory: async () => (await terminalDirectory?.(workspaceId, terminal)) ?? null,
				workspaceId,
			};
			return import('./openTerminalFileLink').then(
				(loaded) =>
					signal.aborted ? CANCELLED : loaded.openTerminalFileLink(link, target, signal),
				() => failed('failed'),
			);
		},
	);
	return sessions === null ? undefined : open;
}
