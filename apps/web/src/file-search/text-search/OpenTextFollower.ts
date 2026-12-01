import type { FileSearchOpenText, FileSearchOpenTexts } from './searchOpenTexts';
import { textSearchRange, type TextSearchMatchRow } from './text-search-results';

/** How long an edited text stays as it is before it is searched again, as VS Code waits. */
const SETTLE = 250;

/** What the results show of a followed text. */
interface OpenTextMatches {
	/** The match opened last; null for none, or one of another text. */
	readonly current: TextSearchMatchRow | null;
	readonly rows: readonly TextSearchMatchRow[];
}

interface OpenTextFollowerOptions {
	/** Takes what an edited text holds now; false while it cannot, after which it is asked again. */
	readonly edited: (text: FileSearchOpenText) => boolean;
	/** The key that the results know a text's file by. */
	readonly keyOf: (path: string) => string;
	/** The open tabs changed. */
	readonly listed: () => void;
	/** What a text's editors highlight; null for none. */
	readonly matchesOf: (key: string) => OpenTextMatches | null;
	/** The cursor left the current match. */
	readonly moved: () => void;
	readonly openTexts: FileSearchOpenTexts;
}

/** Which files are followed, by key. */
interface FollowedFiles {
	has(key: string): boolean;
	readonly size: number;
}

interface FollowedText {
	readonly stop: () => void;
	readonly text: FileSearchOpenText;
	settling: ReturnType<typeof setTimeout> | null;
	shown: OpenTextMatches | null;
}

const NO_FILES: FollowedFiles = new Set<string>();

/**
 * Follows the open tabs' texts of the files a search found, as VS Code's file matches follow their
 * models from the moment a tab shows one until it goes with its last tab: it says when an edited text
 * settled, and keeps its matches highlighted in its editors.
 */
export class OpenTextFollower {
	readonly #options: OpenTextFollowerOptions;
	readonly #texts = new Map<string, FollowedText>();
	#files = NO_FILES;
	#unsubscribe: (() => void) | null = null;

	constructor(options: OpenTextFollowerOptions) {
		this.#options = options;
	}

	/** Follows the texts of these files from now on and no other's; null for none. */
	follow(files: FollowedFiles | null): void {
		this.#files = files ?? NO_FILES;
		if (this.#files.size === 0) {
			this.#unsubscribe?.();
			this.#unsubscribe = null;
		} else {
			this.#unsubscribe ??= this.#options.openTexts.subscribe(() => {
				this.#options.listed();
				this.#match();
			});
		}
		this.#match();
	}

	/** Highlights what the results show of each followed text now. */
	highlight(): void {
		for (const [key, followed] of this.#texts) {
			const matches = this.#options.matchesOf(key);
			const { shown, text } = followed;
			if (matches?.rows === shown?.rows && matches?.current === shown?.current) continue;
			followed.shown = matches;
			if (matches === null) {
				text.highlight(null);
				continue;
			}
			const { current, rows } = matches;
			const ranges = rows.map(textSearchRange);
			text.highlight({
				current: current === null ? null : (ranges[rows.indexOf(current)] ?? null),
				matches: ranges,
				moved: this.#options.moved,
			});
		}
	}

	/** Follows the texts of the files that open tabs show now. */
	#match(): void {
		for (const [key, followed] of this.#texts) {
			if (!this.#files.has(key)) this.#letGo(key, followed);
		}
		for (const text of this.#files.size === 0 ? [] : this.#options.openTexts.list()) {
			const key = this.#options.keyOf(text.path);
			if (this.#files.has(key) && !this.#texts.has(key)) this.#take(key, text);
		}
		this.highlight();
	}

	#take(key: string, text: FileSearchOpenText): void {
		const listeners = [
			text.model.onDidChangeContent(() => this.#settle(followed)),
			text.model.onWillDispose(() => this.#letGo(key, followed)),
		];
		const followed: FollowedText = {
			settling: null,
			shown: null,
			stop: () => {
				for (const listener of listeners) listener.dispose();
			},
			text,
		};
		this.#texts.set(key, followed);
	}

	#settle(followed: FollowedText): void {
		if (followed.settling !== null) clearTimeout(followed.settling);
		followed.settling = setTimeout(() => {
			followed.settling = null;
			if (!this.#options.edited(followed.text)) this.#settle(followed);
		}, SETTLE);
	}

	/** Stops following a text, whose last edits the file's rows keep, as VS Code's do. */
	#letGo(key: string, followed: FollowedText): void {
		this.#texts.delete(key);
		followed.stop();
		if (followed.shown !== null) followed.text.highlight(null);
		if (followed.settling === null) return;
		clearTimeout(followed.settling);
		if (this.#files.has(key)) this.#options.edited(followed.text);
	}
}
