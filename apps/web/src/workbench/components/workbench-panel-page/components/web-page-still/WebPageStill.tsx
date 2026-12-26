import * as React from 'react';

import type {
	WorkbenchWebPageStand,
	WorkbenchWebPageStill,
	WorkbenchWebPages,
} from '../../../../types/workbench-web-pages';
import styles from './WebPageStill.module.css';

interface WebPageStillProps {
	/** The address the page shows, without query and fragment. */
	readonly address: string;
	readonly contentId: string;
	readonly pages: WorkbenchWebPages;
	/** Where the page stands in its place, when it fills only part of it and not from the top left. */
	readonly stand: WorkbenchWebPageStand | null;
	/** The still Desktop sent; null while none has arrived. */
	readonly still: WorkbenchWebPageStill | null;
	readonly title: string;
	/** Hears a press on the still, which the page would have taken. */
	readonly onPress: () => void;
	readonly onWheel: () => void;
}

/**
 * A covered page as the window shows it: the still Desktop captured, which it is told about once it
 * is drawn so that it can hide the page, and until one arrives, the page's title and address, so
 * that its place is never a blank hole.
 */
export function WebPageStill({
	address,
	contentId,
	pages,
	stand,
	still,
	title,
	onPress,
	onWheel,
}: WebPageStillProps): React.ReactNode {
	const image = React.useRef<HTMLImageElement>(null);
	React.useEffect(() => {
		const element = image.current;
		const view = element?.ownerDocument.defaultView ?? null;
		if (element === null || view === null || still === null) return undefined;
		let frame: number | null = null;
		let ended = false;
		// Decoded, then painted: the frame after the next one shows it.
		void element.decode().then(
			() => {
				if (ended) return;
				frame = view.requestAnimationFrame(() => {
					frame = view.requestAnimationFrame(() => {
						frame = null;
						if (!ended) pages.stillShown(contentId, still.stillId);
					});
				});
			},
			() => undefined,
		);
		return () => {
			ended = true;
			if (frame !== null) view.cancelAnimationFrame(frame);
		};
	}, [contentId, pages, still]);
	if (still !== null) {
		return (
			<img
				alt=''
				className={styles['still']}
				data-slot='web-page-still'
				data-stand={stand ?? undefined}
				draggable={false}
				ref={image}
				src={still.source}
				onPointerDown={onPress}
				onWheel={onWheel}
			/>
		);
	}
	return (
		<div
			className={styles['placeholder']}
			data-slot='web-page-placeholder'
			onPointerDown={onPress}
			onWheel={onWheel}
		>
			{title === '' ? null : <p className={styles['title']}>{title}</p>}
			{address === '' ? null : <p className={styles['address']}>{address}</p>}
		</div>
	);
}
