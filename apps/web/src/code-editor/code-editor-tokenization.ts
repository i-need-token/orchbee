/**
 * Tells as Monaco tokenizes text again that it has tokenized before: as a theme starts, whose colors
 * tokens hold, and as the tokenizer of a language that a model has or embeds starts to serve. What
 * shows a model's tokens outside an editor of the model, as a diff's inline view does with the lines
 * a change deleted, draws them again then.
 */
export class CodeEditorTokenization {
	readonly #listeners = new Set<() => void>();

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Tells every listener that Monaco tokenizes again. */
	public restart(): void {
		for (const listener of this.#listeners) listener();
	}
}

/** The page's tokenization, as Monaco's tokenizers and theme serve every editor of the page. */
export const codeEditorTokenization = new CodeEditorTokenization();
