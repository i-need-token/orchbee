import type { OnBeforeRequestListenerDetails } from 'electron';

import { isOwnFile, showsFile, type PageFrame } from './page-files';

type FileRequest = Pick<
	OnBeforeRequestListenerDetails,
	'initiatorOrigin' | 'resourceType' | 'url'
> & { readonly frame?: PageFrame | null };

/**
 * Whether a request of a page's session for a file may read it: only one for a file of this computer,
 * by a file's own document, or by Orchbee, which starts the navigation of a page or a frame without
 * an initiator.
 */
export function mayReadFile({ frame, initiatorOrigin, resourceType, url }: FileRequest): boolean {
	if (!isOwnFile(url)) return false;
	if (initiatorOrigin === undefined) {
		return resourceType === 'mainFrame' || resourceType === 'subFrame';
	}
	return initiatorOrigin === 'file://' || (initiatorOrigin === 'null' && showsFile(frame));
}
