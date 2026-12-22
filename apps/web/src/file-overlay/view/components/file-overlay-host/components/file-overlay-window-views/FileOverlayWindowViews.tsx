import { useId, useLayoutEffect, useState, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import type {
	FileOverlayFrameDrop,
	FileOverlayWindowSlots,
} from '../../../../file-overlay-contract';
import {
	useFileOverlayHostFocusRequest,
	useFileOverlayHostStore,
} from '../../contexts/file-overlay-host-store';
import { FileOverlayFrameBody } from '../file-overlay-frame/components/file-overlay-frame-body/FileOverlayFrameBody';
import { FileOverlayPipTitle } from '../file-overlay-frame/components/file-overlay-pip-title/FileOverlayPipTitle';
import { FileTabRow } from '../file-overlay-frame/components/file-tab-row/FileTabRow';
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
 * floating window: their tabs follow the Tabs of its Area in its row, and while the window shows them,
 * their content, title and title actions take the places of the Area's.
 */
export function FileOverlayWindowViews({
	drop,
	front,
	slots,
}: FileOverlayWindowViewsProps): ReactNode {
	const kind = useFileOverlayHostStore((state) => state.mode.kind);
	const focusRequest = useFileOverlayHostFocusRequest();
	// An ask for views that are not there lapses, so that it cannot move the keys when some are later.
	useLayoutEffect(() => {
		if (focusRequest.count > 0 && kind === 'closed') focusRequest.take();
	}, [focusRequest, kind]);
	const [content, setContent] = useState<HTMLElement | null>(null);
	const { lit } = useFileOverlayFrameDrop(drop, content);
	const idPrefix = useId();
	const panelId = `${idPrefix}-panel`;
	if (kind === 'closed') return null;
	const pip = kind === 'pip';
	return (
		<FileOverlayFrameStoreProvider>
			{slots.row === null
				? null
				: createPortal(
						<FileOverlayWindowPart front={front} place='row'>
							<FileTabRow
								dropEdge={null}
								front={front}
								idPrefix={idPrefix}
								panelId={panelId}
								shown={front && !pip}
							/>
						</FileOverlayWindowPart>,
						slots.row,
					)}
			{!front || slots.titleActions === null
				? null
				: createPortal(
						<FileOverlayWindowPart front place='title-actions'>
							<FileTabTitleActions most={slots.titleActionsMost} rowGroups size='icon-sm' />
						</FileOverlayWindowPart>,
						slots.titleActions,
					)}
			{!front || slots.content === null
				? null
				: createPortal(
						<FileOverlayWindowPart attach={setContent} front lit={lit} place='content'>
							<FileOverlayFrameBody idPrefix={idPrefix} inert={false} panelId={panelId} pip={pip} />
						</FileOverlayWindowPart>,
						slots.content,
					)}
			{!front || slots.pipTitle === null
				? null
				: createPortal(<FileOverlayPipTitle count={slots.count} />, slots.pipTitle)}
		</FileOverlayFrameStoreProvider>
	);
}
