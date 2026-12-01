/** The texts each box of a find widget offers again at most, VS Code's limit. */
export const CODE_EDITOR_FIND_HISTORY_LIMIT = 100;

/** The boxes of a file editor's find widget that offer what they held before. */
export type CodeEditorFindBox = 'find' | 'replace';

/** What the boxes of a Workspace's find widgets held, the oldest first. */
export type CodeEditorFindTexts = Readonly<Record<CodeEditorFindBox, readonly string[]>>;

export const EMPTY_CODE_EDITOR_FIND_TEXTS: CodeEditorFindTexts = { find: [], replace: [] };

/** Where a Workspace's texts are kept. */
export interface CodeEditorFindTextsKeeper {
	readonly read: () => CodeEditorFindTexts;
	readonly write: (texts: CodeEditorFindTexts) => void;
}

/**
 * What the find widgets of the page's file editors held, for the Workspace the page shows. Monaco has
 * one history of each box for the whole page and asks for it as a box shows or changes, so a box that
 * stays through a change of Workspace offers the one before's until a text joins it.
 */
export class CodeEditorFindHistory {
	#keeper: CodeEditorFindTextsKeeper | null = null;
	/** The followed Workspace's texts; null until a box asks for them. */
	#texts: CodeEditorFindTexts | null = null;
	/** What Monaco last read or stored of each box, which its next change starts from. */
	#held = EMPTY_CODE_EDITOR_FIND_TEXTS;

	/** Offers the texts `keeper` keeps, and has it keep them, until the function returned runs. */
	public follow(keeper: CodeEditorFindTextsKeeper): () => void {
		this.#keeper = keeper;
		this.#texts = null;
		return () => {
			if (this.#keeper !== keeper) return;
			this.#keeper = null;
			this.#texts = null;
		};
	}

	/** A box's texts as Monaco reads them. */
	public read(box: CodeEditorFindBox): readonly string[] {
		const texts = this.#current()[box];
		this.#held = { ...this.#held, [box]: texts };
		return texts;
	}

	/**
	 * Takes a box's texts as Monaco stores them after it added or dropped some. Only that change
	 * reaches the followed Workspace, as Monaco may have made it to what it read of another.
	 */
	public store(box: CodeEditorFindBox, stored: readonly string[]): void {
		const held = new Set(this.#held[box]);
		const left = new Set(stored);
		this.#held = { ...this.#held, [box]: stored };
		const current = this.#current();
		const added = stored.filter((text) => !held.has(text));
		const kept = current[box].filter(
			(text) => (left.has(text) || !held.has(text)) && !added.includes(text),
		);
		const next = [...kept, ...added].slice(-CODE_EDITOR_FIND_HISTORY_LIMIT);
		if (
			next.length === current[box].length &&
			next.every((text, at) => text === current[box][at])
		) {
			return;
		}
		this.#texts = { ...current, [box]: next };
		this.#keeper?.write(this.#texts);
	}

	#current(): CodeEditorFindTexts {
		this.#texts ??= this.#keeper?.read() ?? EMPTY_CODE_EDITOR_FIND_TEXTS;
		return this.#texts;
	}
}

/** The page's find history. */
export const codeEditorFindHistory = new CodeEditorFindHistory();
