import type { ReactNode } from 'react';

import type { HtmlPreviewHandle } from '../../../../../../../../../../html-preview';
import type { FileTabContents } from '../../../../../../../../../workspace-stores';
import { useFileOverlayHostFocusRequest } from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabMarkdownActions } from '../../hooks/useFileTabMarkdownActions';
import { useFileTabMarkdownMenu } from '../../hooks/useFileTabMarkdownMenu';
import { useFileTabOpenInBrowser } from '../../hooks/useFileTabOpenInBrowser';
import { useFileTabViews } from '../../hooks/useFileTabViews';

interface FileTabHtmlPreviewActionsProps {
	readonly contents: FileTabContents;
	/** The page that shows; null until one does. */
	readonly handle: HtmlPreviewHandle | null;
	readonly tabId: string;
}

/**
 * What the active tab offers while it shows a page: the way back to its text, its web page and
 * Refresh. It draws nothing.
 */
export function FileTabHtmlPreviewActions({
	contents,
	handle,
	tabId,
}: FileTabHtmlPreviewActionsProps): ReactNode {
	const focusRequest = useFileOverlayHostFocusRequest();
	useFileTabOpenInBrowser(tabId);
	useFileTabMarkdownActions({ refresh: handle === null ? undefined : handle.refresh }, 'html');
	useFileTabMarkdownMenu();
	useFileTabViews('html', 'preview', () => {
		contents.switchView(tabId, 'code');
		focusRequest.ask();
	});
	return null;
}
