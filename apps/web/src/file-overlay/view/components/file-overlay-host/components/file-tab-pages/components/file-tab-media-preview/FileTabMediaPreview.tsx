import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { useEffect, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';

import type { loadCodeEditor } from '../../../../../../../../code-editor';
import type { FileTabPage } from '../../../../../../../workspace-stores';
import { useFileOverlayHostOfferContentFocus } from '../../../../contexts/file-overlay-host-store';
import { FileTabPreviewMessage } from '../file-tab-preview-message/FileTabPreviewMessage';
import styles from './FileTabMediaPreview.module.css';

type MediaPage = Exclude<FileTabPage, { readonly preview: 'html-preview' }>;

/** How long a video plays on out of sight, as on its way to another place. */
const HIDDEN_PLAY_MILLISECONDS = 300;

interface FileTabMediaPreviewProps {
	readonly document: MediaPage['hold']['document'];
	/** The file's name. */
	readonly name: string;
	readonly preview: MediaPage['preview'];
	readonly runtime: Awaited<ReturnType<typeof loadCodeEditor>>;
	readonly shown: boolean;
	readonly tabId: string;
}

/**
 * A PDF file in Chromium's own viewer or a video in its player, or the message that says why it does
 * not show. A video out of sight waits for the person where they left it.
 */
export function FileTabMediaPreview({
	document,
	name,
	preview,
	runtime,
	shown,
	tabId,
}: FileTabMediaPreviewProps): ReactNode {
	const intl = useOrchbeeIntl();
	const state = useSyncExternalStore(document.subscribe, document.getState);
	const source = state.kind === 'media' ? state.source : null;
	/** The content that the player could not play, which a reload may make whole. */
	const [unplayable, setUnplayable] = useState<string | null>(null);
	const shows = source !== null && source !== unplayable;
	const pages = useRef<HTMLIFrameElement>(null);
	const video = useRef<HTMLVideoElement>(null);
	const takeKeys = useMemoizedFn((options: FocusOptions) =>
		(pages.current ?? video.current)?.focus(options),
	);
	useFileOverlayHostOfferContentFocus(tabId, shown && shows ? takeKeys : null);
	useEffect(() => {
		if (shown) return undefined;
		const timer = setTimeout(() => video.current?.pause(), HIDDEN_PLAY_MILLISECONDS);
		return () => clearTimeout(timer);
	}, [shown]);
	const label = intl.formatMessage(fileOverlayMessages.viewPreviewOf, { name });
	if (!shows) {
		return shown && state.kind !== 'loading' ? (
			<FileTabPreviewMessage tabId={tabId}>
				<runtime.MediaPreviewPlaceholder document={document} name={name} state={state} />
			</FileTabPreviewMessage>
		) : null;
	}
	return preview === 'pdf-preview' ? (
		// Desktop gives the viewer the name, which the file's address does not have. Its list of pages,
		// which would take half of a narrow Panel, opens from its own button.
		<iframe
			className={styles['pages']}
			ref={pages}
			src={`${source}#navpanes=0&name=${encodeURIComponent(name)}`}
			title={label}
		/>
	) : (
		<div className={styles['video']}>
			<video
				aria-label={label}
				controls
				ref={video}
				src={source}
				onError={() => setUnplayable(source)}
			/>
		</div>
	);
}
