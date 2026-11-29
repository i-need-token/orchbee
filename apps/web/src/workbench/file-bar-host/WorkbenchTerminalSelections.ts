/** Reads a terminal's selected text; null while nothing is selected. */
type TerminalSelectionText = () => string | null;

/**
 * The selected text of the terminals that show, which Find in Files searches for as it runs with
 * focus in one, as VS Code's terminal Search Workspace does. Terminal viewports register while they
 * show.
 */
export class WorkbenchTerminalSelections {
	readonly #readers = new Map<Element, TerminalSelectionText>();

	/** Reads the selection of the terminal `viewport` shows through `read` until the returned function runs. */
	register(viewport: Element, read: TerminalSelectionText): () => void {
		this.#readers.set(viewport, read);
		return () => {
			if (this.#readers.get(viewport) === read) this.#readers.delete(viewport);
		};
	}

	/**
	 * The selected text of the terminal whose viewport holds focus, its find bar included; null while
	 * no terminal holds it or nothing is selected there.
	 */
	focused(): string | null {
		for (const [viewport, read] of this.#readers) {
			if (!viewport.contains(viewport.ownerDocument.activeElement)) continue;
			const text = read();
			return text === null || text === '' ? null : text;
		}
		return null;
	}
}
