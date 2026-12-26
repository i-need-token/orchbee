import { useLayoutEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import type {
	FileOverlayFrameDrop,
	FileOverlayWindowSlots,
} from '../../../../file-overlay-contract';
import {
	useFileOverlayHostFocusRequest,
	useFileOverlayHostHandContentFocus,
	useFileOverlayHostStore,
} from '../../contexts/file-overlay-host-store';
import { FileOverlayFrameBody } from '../file-overlay-frame/components/file-overlay-frame-body/FileOverlayFrameBody';
import { FileOverlayPipTitle } from '../file-overlay-frame/components/file-overlay-pip-title/FileOverlayPipTitle';
import { useFileTabRowUnsavedLists } from '../file-overlay-frame/components/file-tab-row/hooks/useFileTabRowUnsavedLists';
import { FileTabTitleActions } from '../file-overlay-frame/components/file-tab-title-actions/FileTabTitleActions';
import { FileOverlayFrameStoreProvider } from '../file-overlay-frame/contexts/file-overlay-frame-store';
import { useFileOverlayFrameDrop } from '../file-overlay-frame/hooks/useFileOverlayFrameDrop';
import { FileOverlayWindowPart } from './components/file-overlay-window-part/FileOverlayWindowPart';

interface FileOverlayWindowViewsProps {
	/** Takes the files dropped on the content. */
	readonly drop: FileOverlayFrameDrop | null;
	/** Whether the window shows these views, rather than a Tab of its Area. */
	readonly front: boolean;
	readonly slots: FileOverlayWindowSlots;
}

/**
 * The views this window alone holds, such as a new file's text or what Git wrote, in the Workspace's
 * floating window: while it shows one of them, its content, title and title actions take the places of
 * the Area's. The window's row draws their Tabs. Shrunk, the window shows a picture of the content,
 * which keeps the size and the parts it has in the open window.
 */
export function FileOverlayWindowViews({
	drop,
	front,
	slots,
}: FileOverlayWindowViewsProps): ReactNode {
	const kind = useFileOverlayHostStore((state) => state.mode.kind);
	const tabs = useFileOverlayHostStore((state) => state.tabs);
	const focusRequest = useFileOverlayHostFocusRequest();
	const handContentFocus = useFileOverlayHostHandContentFocus();
	// An ask for views that are not there lapses, so that it cannot move the keys when some are later.
	useLayoutEffect(() => {
		if (focusRequest.count > 0 && kind === 'closed') focusRequest.take();
	}, [focusRequest, kind]);
	const [content, setContent] = useState<HTMLElement | null>(null);
	const { activeId } = tabs;
	const pip = kind === 'pip';
	// The view the window shows holds the keys asked for it until its content can take them.
	useLayoutEffect(() => {
		if (!front || pip || activeId === null || content === null || focusRequest.count === 0) return;
		if (focusRequest.take()) handContentFocus(activeId, content, focusRequest.stands);
	}, [activeId, content, focusRequest, front, handContentFocus, pip]);
	useFileTabRowUnsavedLists(tabs);
	const { lit } = useFileOverlayFrameDrop(drop, content);
	if (kind === 'closed') return null;
	return (
		<FileOverlayFrameStoreProvider>
			{!front || slots.titleActions === null
				? null
				: createPortal(
						<FileOverlayWindowPart place='title-actions'>
							<FileTabTitleActions most={slots.titleActionsMost} rowGroups size='icon-sm' />
						</FileOverlayWindowPart>,
						slots.titleActions,
					)}
			{!front || slots.content === null
				? null
				: createPortal(
						<FileOverlayWindowPart attach={setContent} lit={lit} place='content'>
							<FileOverlayFrameBody
								contentReference={slots.attachView}
								inert={false}
								pip={pip ? 'picture' : null}
							/>
						</FileOverlayWindowPart>,
						slots.content,
					)}
			{!front || slots.pipTitle === null
				? null
				: createPortal(<FileOverlayPipTitle count={slots.count} />, slots.pipTitle)}
		</FileOverlayFrameStoreProvider>
	);
}
