/**
 * Whether the page's file editors and image previews are compact, as they are while they show small
 * and out of reach, in picture-in-picture: an editor shows its text alone, without what frames it or
 * steers through it, and an image fits. It lives apart from Monaco, as the display options do, and
 * nothing keeps it.
 */
class CodeEditorCompactness {
	#compact = false;
	readonly #listeners = new Set<() => void>();

	public readonly isCompact = (): boolean => this.#compact;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	public set(compact: boolean): void {
		if (compact === this.#compact) return;
		this.#compact = compact;
		for (const listener of this.#listeners) listener();
	}
}

/** The page's compactness. */
export const codeEditorCompactness = new CodeEditorCompactness();
