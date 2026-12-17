import { useMemoizedFn } from '@orchbee/foundation/react';
import { useLayoutEffect, useRef, useSyncExternalStore, type ReactNode } from 'react';

import type { FileTabContents } from '../../../../../../../../../workspace-stores';
import {
	useFileOverlayHostOfferContentFocus,
	useFileOverlayHostPageStands,
} from '../../../../../../contexts/file-overlay-host-store';
import { FileTabHtmlPreviewActions } from '../file-tab-html-preview-actions/FileTabHtmlPreviewActions';
import styles from './FileTabPagePlace.module.css';

interface FileTabPagePlaceProps {
	readonly contents: FileTabContents;
	readonly tabId: string;
}

/**
 * Where a view shows its tab's page of an HTML file, a PDF file or a video, which the overlay's
 * `FileTabPages` draw and keep, with what the view offers for it.
 */
export function FileTabPagePlace({ contents, tabId }: FileTabPagePlaceProps): ReactNode {
	const stands = useFileOverlayHostPageStands();
	const readPage = useMemoizedFn(
		() => contents.getPages().find((page) => page.tabId === tabId) ?? null,
	);
	const page = useSyncExternalStore(contents.subscribe, readPage, readPage);
	const id = page?.id ?? null;
	const readHandle = useMemoizedFn(() => (id === null ? null : stands.handleOf(id)));
	const handle = useSyncExternalStore(stands.subscribe, readHandle, readHandle);
	const place = useRef<HTMLDivElement>(null);
	useLayoutEffect(
		() => (id === null || place.current === null ? undefined : stands.stand(id, place.current)),
		[id, stands],
	);
	// A page can take the keys only once it stands here, so its place comes first.
	useFileOverlayHostOfferContentFocus(tabId, handle === null ? null : handle.focus);
	return (
		<>
			{page?.preview === 'html-preview' ? (
				<FileTabHtmlPreviewActions contents={contents} handle={handle} tabId={tabId} />
			) : null}
			<div className={styles['root']} data-slot='file-tab-page-place' ref={place} />
		</>
	);
}
