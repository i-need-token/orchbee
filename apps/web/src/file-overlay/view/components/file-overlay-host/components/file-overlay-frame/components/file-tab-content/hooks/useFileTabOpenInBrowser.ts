import { webPageMessages } from '@orchbee/i18n';
import { useMemo } from 'react';

import { FILE_OVERLAY_PAGE_ACTION_IDS } from '../../../../../../../../file-overlay-actions';
import { useFileOverlayHostWorkspaceId } from '../../../../../contexts/file-overlay-host-store';
import { useFileTabTitleButtons, type FileTabTitleItem } from './useFileTabTitleButtons';

/**
 * Open in Browser at the end of an HTML file's title row, beside its Preview | Code switch, while the
 * calling content is mounted and the window opens the file as a web page.
 */
export function useFileTabOpenInBrowser(tabId: string): void {
	const workspaceId = useFileOverlayHostWorkspaceId();
	const items = useMemo(
		(): readonly FileTabTitleItem[] => [
			{
				actionId: FILE_OVERLAY_PAGE_ACTION_IDS.openInBrowser,
				icon: 'globe',
				id: 'open-in-browser',
				input: { tabId, workspaceId },
				label: webPageMessages.openInBrowser,
			},
		],
		[tabId, workspaceId],
	);
	useFileTabTitleButtons(items, 1);
}
