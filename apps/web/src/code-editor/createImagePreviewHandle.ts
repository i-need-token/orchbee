import type { ImagePreviewHandle, ImagePreviewStatus } from './image-preview-handle';
import type { ImagePreviewDocument } from './ImagePreviewDocument';
import type { ImageViewer } from './ImageViewer';

interface ImagePreviewHandleOptions {
	readonly document: ImagePreviewDocument;
	readonly focus: (options?: FocusOptions) => void;
	readonly viewer: ImageViewer;
}

function same(left: ImagePreviewStatus, right: ImagePreviewStatus): boolean {
	return (
		left.size === right.size &&
		left.image?.factor === right.image?.factor &&
		left.image?.height === right.image?.height &&
		left.image?.scale === right.image?.scale &&
		left.image?.width === right.image?.width
	);
}

/** The handle of a preview that shows `document` in `viewer`. */
export function createImagePreviewHandle({
	document,
	focus,
	viewer,
}: ImagePreviewHandleOptions): ImagePreviewHandle {
	const read = (): ImagePreviewStatus => {
		const state = document.getState();
		// The viewer keeps the image it showed behind the message of a read that failed.
		return state.kind === 'image'
			? { image: viewer.getImage() ?? null, size: state.picture.size }
			: { image: null, size: null };
	};
	let status = read();
	return {
		focus,
		setScale: (scale) => viewer.setScale(scale),
		status: () => {
			const next = read();
			if (!same(next, status)) status = next;
			return status;
		},
		subscribeStatus: (listener) => {
			const stops = [document.subscribe(listener), viewer.subscribe(listener)];
			return () => {
				for (const stop of stops) stop();
			};
		},
		zoomIn: () => viewer.zoomIn(),
		zoomOut: () => viewer.zoomOut(),
	};
}
