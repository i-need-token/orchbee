/** What an image preview's owner does with it. */
export interface ImagePreviewHandle {
	/** Gives the keys to the image, or to the message that says why it shows none. */
	focus(): void;
}
