/** The texts each box of a find widget offers again at most, VS Code's limit. */
export const CODE_EDITOR_FIND_HISTORY_LIMIT = 100;

/** The boxes of a file editor's find widget that offer what they held before. */
export type CodeEditorFindBox = 'find' | 'replace';

/** The options of a file editor's find widget that stay as they were left. */
export const CODE_EDITOR_FIND_OPTIONS = [
	'match-case',
	'preserve-case',
	'regex',
	'whole-word',
] as const;

export type CodeEditorFindOption = (typeof CODE_EDITOR_FIND_OPTIONS)[number];

/** What a Workspace's find widgets keep. */
export interface CodeEditorFindRecord {
	/** What their find boxes held, the oldest first. */
	readonly find: readonly string[];
	/** The options that are on. */
	readonly options: readonly CodeEditorFindOption[];
	/** What their replace boxes held, the oldest first. */
	readonly replace: readonly string[];
}

export const EMPTY_CODE_EDITOR_FIND_RECORD: CodeEditorFindRecord = {
	find: [],
	options: [],
	replace: [],
};

/** Where each Workspace's record is kept. */
export interface CodeEditorFindKeeper {
	readonly read: (workspaceId: string) => CodeEditorFindRecord;
	/** The Workspace the page shows as it is asked; null for none. */
	readonly workspaceId: () => string | null;
	readonly write: (workspaceId: string, record: CodeEditorFindRecord) => void;
}

/**
 * What the find widgets of the page's file editors held and how their options were left, for the
 * Workspace the page shows. Monaco has one history of each box for the whole page and asks for it as a
 * box shows or changes, so a box that stays through a change of Workspace offers the one before's until
 * a text joins it. It asks for the options as an editor takes another text, in the commit that shows
 * another Workspace, so the Workspace is the one the page shows as it asks.
 */
export class CodeEditorFindHistory {
	#keeper: CodeEditorFindKeeper | null = null;
	/** The record of the Workspace shown as it was last asked for; null until it is. */
	#shown: { readonly record: CodeEditorFindRecord; readonly workspaceId: string | null } | null =
		null;
	/** What Monaco last read or stored of each box, which its next change starts from. */
	readonly #held: Record<CodeEditorFindBox, readonly string[]> = { find: [], replace: [] };

	/** Offers the records `keeper` keeps, and has it keep them, until the function returned runs. */
	public follow(keeper: CodeEditorFindKeeper): () => void {
		this.#keeper = keeper;
		this.#shown = null;
		return () => {
			if (this.#keeper !== keeper) return;
			this.#keeper = null;
			this.#shown = null;
		};
	}

	/** Whether an option is on. */
	public isOn(option: CodeEditorFindOption): boolean {
		return this.#current().options.includes(option);
	}

	/** Takes an option as a find widget leaves it. */
	public setOption(option: CodeEditorFindOption, on: boolean): void {
		const current = this.#current();
		if (current.options.includes(option) === on) return;
		const others = current.options.filter((each) => each !== option);
		this.#keep({ ...current, options: on ? [...others, option] : others });
	}

	/** A box's texts as Monaco reads them. */
	public read(box: CodeEditorFindBox): readonly string[] {
		const texts = this.#current()[box];
		this.#held[box] = texts;
		return texts;
	}

	/**
	 * Takes a box's texts as Monaco stores them after it added or dropped some. Only that change
	 * reaches the shown Workspace, as Monaco may have made it to what it read of another.
	 */
	public store(box: CodeEditorFindBox, stored: readonly string[]): void {
		const held = new Set(this.#held[box]);
		const left = new Set(stored);
		this.#held[box] = stored;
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
		this.#keep({ ...current, [box]: next });
	}

	#current(): CodeEditorFindRecord {
		const workspaceId = this.#keeper?.workspaceId() ?? null;
		if (this.#shown?.workspaceId !== workspaceId) {
			const record =
				workspaceId === null
					? EMPTY_CODE_EDITOR_FIND_RECORD
					: (this.#keeper?.read(workspaceId) ?? EMPTY_CODE_EDITOR_FIND_RECORD);
			this.#shown = { record, workspaceId };
		}
		return this.#shown.record;
	}

	#keep(record: CodeEditorFindRecord): void {
		const workspaceId = this.#shown?.workspaceId ?? null;
		this.#shown = { record, workspaceId };
		if (workspaceId !== null) this.#keeper?.write(workspaceId, record);
	}
}

/** The page's find history. */
export const codeEditorFindHistory = new CodeEditorFindHistory();
