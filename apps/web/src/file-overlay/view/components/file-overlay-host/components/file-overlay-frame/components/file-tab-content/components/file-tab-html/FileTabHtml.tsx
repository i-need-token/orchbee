import type { ReactNode } from 'react';

import type { FileTabContents } from '../../../../../../../../../workspace-stores';
import { useFileOverlayHostFocusRequest } from '../../../../../../contexts/file-overlay-host-store';
import { useFileTabOpenInBrowser } from '../../hooks/useFileTabOpenInBrowser';
import { useFileTabViews } from '../../hooks/useFileTabViews';

interface FileTabHtmlProps {
	readonly contents: FileTabContents;
	readonly tabId: string;
}

/**
 * The way from an HTML file's text to its page in the text's place, and to its web page. It draws
 * nothing.
 */
export function FileTabHtml({ contents, tabId }: FileTabHtmlProps): ReactNode {
	const focusRequest = useFileOverlayHostFocusRequest();
	useFileTabOpenInBrowser(tabId);
	useFileTabViews('html', 'code', () => {
		contents.switchView(tabId, 'preview');
		focusRequest.ask();
	});
	return null;
}
