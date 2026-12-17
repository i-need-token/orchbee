import type { ReactNode } from 'react';

import type { HtmlPreviewHandle } from '../../../../../../../../../../html-preview';
import type { FileTabContents } from '../../../../../../../../../workspace-stores';
import {
	useFileOverlayHostFocusRequest,
	useFileOverlayHostOfferContentFocus,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabMarkdownActions } from '../../hooks/useFileTabMarkdownActions';
import { useFileTabMarkdownMenu } from '../../hooks/useFileTabMarkdownMenu';
import { useFileTabViews } from '../../hooks/useFileTabViews';

interface FileTabHtmlPreviewActionsProps {
	readonly contents: FileTabContents;
	/** The page that shows; null until one does. */
	readonly handle: HtmlPreviewHandle | null;
	readonly tabId: string;
}

/**
 * What the active tab offers while it shows a page: the way back to its text, Refresh, and the keys an
 * ask gave its tab. It draws nothing.
 */
export function FileTabHtmlPreviewActions({
	contents,
	handle,
	tabId,
}: FileTabHtmlPreviewActionsProps): ReactNode {
	const focusRequest = useFileOverlayHostFocusRequest();
	useFileOverlayHostOfferContentFocus(tabId, handle === null ? null : handle.focus);
	useFileTabMarkdownActions({ refresh: handle === null ? undefined : handle.refresh }, 'html');
	useFileTabMarkdownMenu();
	useFileTabViews('html', 'preview', () => {
		contents.switchView(tabId, 'code');
		focusRequest.ask();
	});
	return null;
}
