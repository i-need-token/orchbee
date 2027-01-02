import type { ActionInputValidation, ActionSignature } from '@orchbee/actions';
import type { DroppedPathPlatform } from '@orchbee/terminal/dropped-paths';

export const TERMINAL_ACTION_IDS = {
	clear: 'terminal.clear',
	takeControl: 'terminal.control.take',
	copyLink: 'terminal.link.copy',
	copySelection: 'terminal.selection.copy',
	findNext: 'terminal.search.next',
	findOpen: 'terminal.search.open',
	findPrevious: 'terminal.search.previous',
	hintsOpen: 'terminal.hints.open',
	insertPaths: 'terminal.paths.insert',
	openLink: 'terminal.link.open',
	paste: 'terminal.clipboard.paste',
	promptNext: 'terminal.history.prompt-next',
	promptPrevious: 'terminal.history.prompt-previous',
	quotaResumeDecline: 'terminal.quota-resume.decline',
	quotaResumeRequest: 'terminal.quota-resume.request',
	reset: 'terminal.reset',
	scrollLineDown: 'terminal.history.scroll-line-down',
	scrollLineUp: 'terminal.history.scroll-line-up',
	scrollPageDown: 'terminal.history.scroll-page-down',
	scrollPageUp: 'terminal.history.scroll-page-up',
	scrollToBottom: 'terminal.history.scroll-bottom',
	scrollToTop: 'terminal.history.scroll-top',
	selectAll: 'terminal.selection.select-all',
	insertText: 'terminal.text.insert',
} as const;

export type WorkbenchTerminalActionId =
	(typeof TERMINAL_ACTION_IDS)[keyof typeof TERMINAL_ACTION_IDS];

/**
 * The scope a mounted terminal registers its Actions in, named by the terminal it presents. While a
 * Panel shows the conversation of the terminal's Agent in its place, that conversation takes there
 * what the person brings from elsewhere in the window: `terminal.paths.insert` and
 * `terminal.text.insert` add it to the next message.
 */
export function terminalActionScopeId(presentationId: string): string {
	return `workbench.terminal:${presentationId}`;
}

/** A link to follow or to copy, with the facts that pin it to where the terminal showed it. */
export interface WorkbenchTerminalLinkActionInput {
	/** Absent only for a file chosen by its name, on the card that looks into it. */
	readonly context?:
		| {
				readonly column: number;
				readonly generation: string;
				readonly linkEpoch: string;
				readonly revision: string;
				readonly row: string;
		  }
		| undefined;
	readonly target:
		| {
				readonly column?: number | undefined;
				readonly kind: 'file';
				readonly line?: number | undefined;
				readonly path: string;
		  }
		| { readonly kind: 'unknown'; readonly value: string }
		| { readonly kind: 'url'; readonly url: string };
	/**
	 * A web address opens the other way, as the second item of the link's bar does, rather than the
	 * way the person's setting makes the main one.
	 */
	readonly way?: 'other' | undefined;
}

/** A text for the terminal's find to look for, as Search hands over one that matched nothing. */
export interface WorkbenchTerminalFindInput {
	readonly query: string;
}

/** Files and folders to type into a terminal, as absolute paths on the machine that holds them. */
export interface WorkbenchTerminalPathsInput {
	readonly paths: readonly string[];
	/** The family of that machine, whose shell reads the paths. */
	readonly platform: DroppedPathPlatform;
}

/** Text to type into a terminal's input as a paste of it, which presses no key of its own. */
export interface WorkbenchTerminalTextInput {
	/**
	 * Types the text only while the program there takes it as one bracketed paste, as the terminal's
	 * Host decides when the text arrives, so that no key of it can answer a question; else nothing is
	 * typed, and the Action is blocked with `paste-refused`.
	 */
	readonly bracketed?: true | undefined;
	readonly text: string;
}

/** Minimal terminal intent catalog owned by the containing Workbench. */
export interface WorkbenchTerminalActionCatalog {
	readonly 'terminal.clear': ActionSignature<void>;
	readonly 'terminal.clipboard.paste': ActionSignature<void>;
	/** Takes the terminal's input and size from the Client holding them, for this surface. */
	readonly 'terminal.control.take': ActionSignature<void>;
	readonly 'terminal.history.prompt-next': ActionSignature<void>;
	readonly 'terminal.history.prompt-previous': ActionSignature<void>;
	readonly 'terminal.history.scroll-line-down': ActionSignature<void>;
	readonly 'terminal.history.scroll-line-up': ActionSignature<void>;
	readonly 'terminal.history.scroll-page-down': ActionSignature<void>;
	readonly 'terminal.history.scroll-page-up': ActionSignature<void>;
	readonly 'terminal.history.scroll-bottom': ActionSignature<void>;
	readonly 'terminal.history.scroll-top': ActionSignature<void>;
	readonly 'terminal.hints.open': ActionSignature<void>;
	/** Copies what a link names, a file's whole path or an address, and opens nothing. */
	readonly 'terminal.link.copy': ActionSignature<WorkbenchTerminalLinkActionInput>;
	readonly 'terminal.link.open': ActionSignature<WorkbenchTerminalLinkActionInput>;
	/** Types paths into the terminal as a drop of them does: it takes focus, then pastes them. */
	readonly 'terminal.paths.insert': ActionSignature<WorkbenchTerminalPathsInput>;
	/** Keeps the terminal's Agent from going on by itself after the usage limit it stopped at. */
	readonly 'terminal.quota-resume.decline': ActionSignature<void>;
	/** Has it go on once that limit has reset, or at once where it has. */
	readonly 'terminal.quota-resume.request': ActionSignature<void>;
	readonly 'terminal.reset': ActionSignature<void>;
	readonly 'terminal.search.next': ActionSignature<void>;
	/** Opens the find with the text given, else with the selected text, else with its last text. */
	readonly 'terminal.search.open': ActionSignature<WorkbenchTerminalFindInput | undefined>;
	readonly 'terminal.search.previous': ActionSignature<void>;
	readonly 'terminal.selection.copy': ActionSignature<void>;
	readonly 'terminal.selection.select-all': ActionSignature<void>;
	/** Types text into the terminal as a paste of it does, once it takes focus. */
	readonly 'terminal.text.insert': ActionSignature<WorkbenchTerminalTextInput>;
}

/** At least one path, each a nonempty string of at most 16,384 characters, for a POSIX or Windows shell. */
export const workbenchTerminalPathsInput: ActionInputValidation<WorkbenchTerminalPathsInput> = {
	name: 'terminal-paths',
	parse(input) {
		if (!isRecord(input)) return { code: 'invalid-terminal-paths', success: false };
		const { paths, platform } = input;
		return Array.isArray(paths) &&
			paths.length > 0 &&
			paths.every((path): path is string => isBoundedString(path)) &&
			(platform === 'posix' || platform === 'windows')
			? { data: { paths: [...paths], platform }, success: true }
			: { code: 'invalid-terminal-paths', success: false };
	},
};

/** A nonempty text of at most 16,384 characters, and whether only as one bracketed paste. */
export const workbenchTerminalTextInput: ActionInputValidation<WorkbenchTerminalTextInput> = {
	name: 'terminal-text',
	parse(input) {
		if (!isRecord(input)) return { code: 'invalid-terminal-text', success: false };
		const { bracketed, text } = input;
		return isBoundedString(text) && (bracketed === undefined || bracketed === true)
			? { data: { bracketed, text }, success: true }
			: { code: 'invalid-terminal-text', success: false };
	},
};

function isRecord(value: unknown): value is Readonly<Record<string, unknown>> {
	return value !== null && typeof value === 'object' && !Array.isArray(value);
}

function isBoundedString(value: unknown): value is string {
	return typeof value === 'string' && value.length > 0 && value.length <= 16_384;
}
