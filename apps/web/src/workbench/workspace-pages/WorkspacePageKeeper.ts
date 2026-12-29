/**
 * What a window keeps of each of its pages of a kind while the page is in its layout, so that one that
 * moves to another Panel looks as it did, and how the ones it shows take the keyboard.
 */
export class WorkspacePageKeeper<Kept> {
	readonly #focuses = new Map<string, () => void>();
	readonly #kept = new Map<string, Kept>();

	readonly bindFocus = (contentId: string, focus: () => void): (() => void) => {
		this.#focuses.set(contentId, focus);
		return () => {
			if (this.#focuses.get(contentId) === focus) this.#focuses.delete(contentId);
		};
	};

	readonly focus = (contentId: string): void => {
		this.#focuses.get(contentId)?.();
	};

	/** What is kept of a page, made by the first Panel to show it. */
	readonly of = (contentId: string, create: () => Kept): Kept => {
		const known = this.#kept.get(contentId);
		if (known !== undefined) return known;
		const made = create();
		this.#kept.set(contentId, made);
		return made;
	};

	/** Drops what is kept of the pages that left the layout. */
	retain(contentIds: ReadonlySet<string>): void {
		for (const contentId of this.#kept.keys()) {
			if (!contentIds.has(contentId)) this.#kept.delete(contentId);
		}
	}
}
