import type { ImageViewerImage, ImageViewerScale } from './ImageViewer';

/** What an image preview shows of its file, as VS Code's status bar says it. */
export interface ImagePreviewStatus {
	/** The shown image; null where the file's content is none. */
	readonly image: ImageViewerImage | null;
	/** The file's size in bytes; null where it could not be read. */
	readonly size: number | null;
}

/** What an image preview's owner does with it. */
export interface ImagePreviewHandle {
	/**
	 * Gives the keys to the image, or to the message that says why it shows none, without scrolling,
	 * and its focus ring as `options` say.
	 */
	focus(options?: FocusOptions): void;
	setScale(scale: ImageViewerScale): void;
	/** The same object until what it says changes. */
	status(): ImagePreviewStatus;
	subscribeStatus(listener: () => void): () => void;
	zoomIn(): void;
	zoomOut(): void;
}
