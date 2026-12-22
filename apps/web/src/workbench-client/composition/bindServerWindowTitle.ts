import {
	resolveActiveTerminalPresentationId,
	type WorkbenchProjectWorkspaceRuntime,
} from '../../workbench';
import type { TerminalPresentationId } from '@orchbee/workbench-client-protocol';

import type { ServerConnection } from '../server-connection';
import {
	findServerPresentation,
	ServerWindowTitle,
	type ServerWorkbenchSession,
} from '../server-workbench';

/** A window's title and focus; the Server sends a title only to a focused or newly attached one. */
export interface ServerTitleWindow {
	readonly document: Pick<Document, 'hasFocus' | 'title'>;
	addEventListener(type: 'blur' | 'focus', listener: () => void): void;
	removeEventListener(type: 'blur' | 'focus', listener: () => void): void;
}

interface ServerWindowTitleBinding {
	/** Reads the context again after something it names changed outside a publication. */
	readonly refresh: () => void;
	/** Reads the context again when this terminal's title is the one it names. */
	readonly terminalTitleChanged: (presentationId: TerminalPresentationId) => void;
	dispose(): void;
}

/**
 * Keeps a window named after the Session's title policy, as the TUI keeps its outer terminal. It
 * listens with the window's focus and the TUI's display context: the active Workspace's label, the
 * active Tab's name in the Area the keys act on, as its strip shows it, the focused terminal's own
 * label, and the title its program set. It listens anew whenever any of them changes.
 */
export function bindServerWindowTitle({
	connection,
	runtime,
	session,
	terminalTitle,
	titleWindow,
}: {
	readonly connection: Pick<ServerConnection, 'subscribe'>;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
	readonly session: Pick<ServerWorkbenchSession, 'snapshot' | 'subscribe'>;
	/** A terminal's program title as its chrome names it, while it comes from the terminal shown. */
	readonly terminalTitle: (presentationId: TerminalPresentationId) => string | null;
	readonly titleWindow: ServerTitleWindow;
}): ServerWindowTitleBinding {
	const windowTitle = new ServerWindowTitle(connection, session.snapshot.sessionId, (title) => {
		titleWindow.document.title = title;
	});
	let disposed = false;
	let namedPresentationId: TerminalPresentationId | null = null;
	const refresh = (): void => {
		if (disposed) return;
		const { snapshot } = session;
		const location = runtime.getSnapshot().activeLocation;
		const workspace =
			location.kind === 'workspace'
				? snapshot.navigation.workspaces.find(
						({ workspaceId }) => workspaceId === location.workspaceId,
					)
				: undefined;
		const context = workspace === undefined ? null : runtime.getFocusedTerminalContext();
		const activeTabId = context?.tabModel.getSnapshot().activeTabId ?? null;
		// The name the Tab strip shows, not the stored label.
		const tabName =
			context === null || activeTabId === null
				? null
				: context.panelWorkspaceStore.getTabTitle(activeTabId);
		const presentationId = context === null ? null : resolveActiveTerminalPresentationId(runtime);
		namedPresentationId = presentationId;
		windowTitle.update(titleWindow.document.hasFocus(), {
			panel:
				(presentationId === null
					? null
					: findServerPresentation(snapshot, presentationId)?.customLabel) ?? '',
			tab: tabName ?? '',
			terminalTitle: (presentationId === null ? null : terminalTitle(presentationId)) ?? '',
			workspace: workspace?.label ?? '',
		});
	};
	const stopPublication = session.subscribe(refresh);
	const stopNavigation = runtime.subscribeNavigation(refresh);
	// A Tab's name follows its focused Panel and terminal titles, which the topology holds.
	const stopTopology = runtime.subscribeTerminalTopology(refresh);
	// Losing focus counts too: the Server brings a window forward only when its focus turns on.
	titleWindow.addEventListener('focus', refresh);
	titleWindow.addEventListener('blur', refresh);
	refresh();
	return {
		dispose: () => {
			if (disposed) return;
			disposed = true;
			stopPublication();
			stopNavigation();
			stopTopology();
			titleWindow.removeEventListener('focus', refresh);
			titleWindow.removeEventListener('blur', refresh);
			windowTitle.dispose();
		},
		refresh,
		terminalTitleChanged: (presentationId) => {
			if (presentationId === namedPresentationId) refresh();
		},
	};
}
