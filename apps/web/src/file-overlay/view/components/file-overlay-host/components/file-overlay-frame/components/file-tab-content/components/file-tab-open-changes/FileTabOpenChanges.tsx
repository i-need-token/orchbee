import { sourceControlMessages } from '@orchbee/i18n';
import { useMemo, useSyncExternalStore, type ReactNode } from 'react';

import type { FileResource } from '../../../../../../../../../../file-session';
import { FILE_OVERLAY_ACTION_IDS } from '../../../../../../../../../file-overlay-actions';
import {
	useFileOverlayHostChanges,
	useFileOverlayHostWorkspaceId,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabTitleButtons, type FileTabTitleItem } from '../../hooks/useFileTabTitleButtons';

const NO_ITEMS: readonly FileTabTitleItem[] = [];
const subscribeToNothing = (): (() => void) => () => undefined;

/**
 * VS Code's Open Changes in a file tab's title while Source Control lists a change of its file: it
 * opens the change, the Changes group's before the staged one's, as a preview with the keys. A file
 * whose change opens as the file itself, as an untracked one, offers nothing. It draws nothing.
 */
export function FileTabOpenChanges({ resource }: { readonly resource: FileResource }): ReactNode {
	const changes = useFileOverlayHostChanges();
	const workspaceId = useFileOverlayHostWorkspaceId();
	const change = useSyncExternalStore(
		changes?.subscribe ?? subscribeToNothing,
		() => changes?.change(resource) ?? null,
	);
	const items = useMemo(
		(): readonly FileTabTitleItem[] =>
			change === null
				? NO_ITEMS
				: [
						{
							actionId: FILE_OVERLAY_ACTION_IDS.openFile,
							icon: 'compare-changes',
							id: 'git.openChange',
							input: { change, focus: true, preview: true, workspaceId },
							label: sourceControlMessages.openChange,
						},
					],
		[change, workspaceId],
	);
	useFileTabTitleButtons(items);
	return null;
}
