/**
 * How the page's file editors show their text: what VS Code's View and Selection menus, and the hint
 * in an empty editor, switch in its settings. Here it is this device's memory of them, the same for every editor.
 */
export interface CodeEditorDisplayOptions {
	/** Whether the mouse and Shift with an arrow select columns. */
	readonly columnSelection: boolean;
	/** Whether a new file that is empty says how to start, until the person chose not to see it. */
	readonly emptyHint: boolean;
	readonly minimap: boolean;
	/** The key that adds a cursor with a click; the other one follows a link. */
	readonly multiCursorModifier: 'alt' | 'ctrlCmd';
	readonly renderControlCharacters: boolean;
	readonly renderWhitespace: CodeEditorRenderWhitespace;
	readonly stickyScroll: boolean;
}

/** Which whitespace shows a mark. */
export const CODE_EDITOR_RENDER_WHITESPACE = [
	'none',
	'boundary',
	'selection',
	'trailing',
	'all',
] as const;

type CodeEditorRenderWhitespace = (typeof CODE_EDITOR_RENDER_WHITESPACE)[number];

/** VS Code's defaults. */
export const DEFAULT_CODE_EDITOR_DISPLAY_OPTIONS: CodeEditorDisplayOptions = {
	columnSelection: false,
	emptyHint: true,
	minimap: true,
	multiCursorModifier: 'alt',
	renderControlCharacters: true,
	renderWhitespace: 'selection',
	stickyScroll: true,
};

/**
 * The page's display options. They live apart from Monaco, as the editor font zoom does, so the
 * Workbench's Actions change them whether or not the editor has loaded.
 */
export class CodeEditorDisplay {
	#options = DEFAULT_CODE_EDITOR_DISPLAY_OPTIONS;
	readonly #listeners = new Set<() => void>();

	public readonly getOptions = (): CodeEditorDisplayOptions => this.#options;

	public readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	public change(change: Partial<CodeEditorDisplayOptions>): void {
		this.#options = { ...this.#options, ...change };
		for (const listener of this.#listeners) listener();
	}
}

/** The page's display options. */
export const codeEditorDisplay = new CodeEditorDisplay();
