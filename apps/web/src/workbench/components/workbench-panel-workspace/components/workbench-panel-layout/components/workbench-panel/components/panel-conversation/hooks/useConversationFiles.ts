import * as React from 'react';

import type { LiveFileFinder } from '../../../../../../../../../../agent-conversation-live';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../../types/panel-workspace-view';

/**
 * The files and folders under where a Panel's main terminal stands, for the person to name after `@`
 * in the conversation of the Agent it runs, as its own file links find them; null where the window
 * offers no files.
 */
export function useConversationFiles(
	view: WorkbenchPanelWorkspaceView,
	panelId: string,
	presentationId: string,
): LiveFileFinder | null {
	const fileLinks = view.terminalFileLinks;
	return React.useMemo(
		() =>
			fileLinks === undefined
				? null
				: (query: string, named: readonly string[], signal: AbortSignal) =>
						fileLinks.find({ panelId, presentationId }, query, named, signal),
		[fileLinks, panelId, presentationId],
	);
}
