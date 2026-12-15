/**
 * Which file editors and image previews are compact, as those of a box are while it shows small and
 * out of reach, in picture-in-picture: an editor shows its text alone, without what frames it or
 * steers through it, and an image fits. Those outside the box, as a Panel's, stay as they are. It
 * lives apart from Monaco, as the display options do, and nothing keeps it.
 */
class CodeEditorCompactness {
	#box: Element | null = null;
	readonly #listeners = new Set<() => void>();

	/** The box whose editors and images are compact; null while none is. */
	public readonly box = (): Element | null => this.#box;

	/** Whether the editor or image whose element is `node` is compact, as one inside the box is. */
	public readonly isCompact = (node: Node | null): boolean =>
		this.#box !== null && node !== null && this.#box.contains(node);

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/**
	 * Makes the editors and images inside `box` compact, and every other one not; null for none.
	 */
	public set(box: Element | null): void {
		if (box === this.#box) return;
		this.#box = box;
		for (const listener of this.#listeners) listener();
	}
}

/** The page's compactness. */
export const codeEditorCompactness = new CodeEditorCompactness();
