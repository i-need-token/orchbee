/** The dropdown menus and popovers open from one part of a page, for what closes them all at once. */
export class OpenPopups {
	readonly #closes = new Set<() => void>();

	/** Counts the popup that `close` closes among them, until what this answers is called. */
	add(close: () => void): () => void {
		this.#closes.add(close);
		return () => {
			this.#closes.delete(close);
		};
	}

	/** Closes each, a submenu before the menu it opened from. */
	closeAll(): void {
		for (const close of [...this.#closes].reverse()) close();
	}
}
