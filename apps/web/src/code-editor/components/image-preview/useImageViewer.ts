import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { useLayoutEffect, useState, type RefObject } from 'react';

import { codeEditorCompactness } from '../../code-editor-compactness';
import type { CodeEditorViewStates } from '../../CodeEditorViewStates';
import { ImageViewer, type ImageViewerViewState } from '../../ImageViewer';

interface ImageViewerOptions {
	/** The scroll container the viewer zooms in. */
	readonly element: RefObject<HTMLDivElement | null>;
	readonly image: RefObject<HTMLImageElement | null>;
	readonly platform: KeyboardShortcutPlatform;
	/** The `data:` URL to show, or null while there is none. */
	readonly source: string | null;
	/** The key the shown file's view state is kept under. */
	readonly viewStateKey: string;
	readonly viewStates: CodeEditorViewStates<ImageViewerViewState>;
}

interface ShownImageViewer {
	/**
	 * Whether the file's content decoded as an image, once that is known; content that takes its place
	 * leaves what it decoded as until it has decoded itself.
	 */
	readonly outcome: 'decoded' | 'pending' | 'undecodable';
	readonly viewer: ImageViewer | null;
}

/**
 * VS Code's image viewer over the preview's elements while the preview is mounted. It shows each
 * source with the file's saved zoom and scroll, and saves them when the source changes or the
 * preview unmounts. It fits the image while the page is compact.
 */
export function useImageViewer({
	element,
	image,
	platform,
	source,
	viewStateKey,
	viewStates,
}: ImageViewerOptions): ShownImageViewer {
	const [viewer, setViewer] = useState<ImageViewer | null>(null);
	const [tried, setTried] = useState<{
		readonly decoded: boolean;
		readonly viewStateKey: string;
	} | null>(null);

	useLayoutEffect(() => {
		const container = element.current;
		const shown = image.current;
		if (container === null || shown === null) return undefined;
		const created = new ImageViewer(container, shown, platform);
		setViewer(created);
		return () => created.dispose();
	}, [element, image, platform]);

	useLayoutEffect(() => {
		if (viewer === null) return undefined;
		const follow = (): void => viewer.setCompact(codeEditorCompactness.isCompact(element.current));
		follow();
		return codeEditorCompactness.subscribe(follow);
	}, [element, viewer]);

	// A layout effect, so the cleanup reads the scroll position before the viewer leaves the page.
	useLayoutEffect(() => {
		if (viewer === null || source === null) return undefined;
		let current = true;
		let shows = false;
		void viewer.setSource(source, viewStates.get(viewStateKey)).then((decoded) => {
			shows = decoded;
			if (current) setTried({ decoded, viewStateKey });
		});
		// Until its own source shows, the viewer shows the one before.
		const read = (): ImageViewerViewState | null =>
			shows ? (viewer.getViewState() ?? null) : null;
		const stopShowing = viewStates.show(viewStateKey, read);
		return () => {
			current = false;
			stopShowing();
			viewer.cancelPendingSource();
			const shown = read();
			if (shown !== null) viewStates.set(viewStateKey, shown);
		};
	}, [source, viewStateKey, viewStates, viewer]);

	if (source === null || tried?.viewStateKey !== viewStateKey)
		return { outcome: 'pending', viewer };
	return { outcome: tried.decoded ? 'decoded' : 'undecodable', viewer };
}
