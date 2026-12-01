import type { QuickOpenLink, QuickOpenRange } from '../model';
import type { TextSearchPlace } from '../text-search';
import { QUICK_OPEN_REMOVE_BUTTON } from './quick-open-picks';
import type { QuickOpenUpdate, QuickOpenValue } from './quick-open-rows';
import { QUICK_SEARCH_OPEN_BUTTON, QUICK_SEARCH_VIEW_BUTTON } from './quick-search-picks';
import {
	QUICK_OPEN_PREFIXES,
	quickOpenHelpEntries,
	type QuickOpenHelpTexts,
	type QuickOpenPrefix,
} from './quick-open-help';
import { quickOpenLinkEntry, type QuickOpenLinkTexts } from './quickOpenLinkEntry';
import { QuickOpenRun, type QuickOpenFileTexts, type QuickOpenRunOptions } from './QuickOpenRun';
import {
	QuickSearchRun,
	type QuickSearchRunOptions,
	type QuickSearchTexts,
} from './QuickSearchRun';

/** Quick Open's copy, in the person's language. */
export interface QuickOpenTexts
	extends QuickOpenFileTexts, QuickOpenHelpTexts, QuickOpenLinkTexts, QuickSearchTexts {
	readonly goToLineWithoutEditor: string;
}

/** What Quick Open is asked for: a file, a link, or the text found in the Search view. */
export type QuickOpenOutcome =
	| {
			/** Whether it may lie past the root, as what the history lists and a typed path do. */
			readonly granted: boolean;
			readonly kind: 'file';
			readonly range: QuickOpenRange | null;
			readonly resource: Extract<QuickOpenValue, { readonly kind: 'file' }>['resource'];
	  }
	| { readonly kind: 'link'; readonly link: QuickOpenLink }
	| {
			/** Where in the results to go; null for the search box. */
			readonly at: TextSearchPlace | null;
			readonly kind: 'search-view';
			readonly pattern: string;
	  };

interface QuickOpenAccessOptions
	extends Omit<QuickOpenRunOptions, 'texts'>, Omit<QuickSearchRunOptions, 'texts'> {
	/** Whether Go to Line would open now, which a typed `:` hands over to. */
	readonly canGoToLine: () => boolean;
	/** Ends the pick, as when another session takes over from it. */
	readonly end: () => void;
	/** Ends the pick for what was asked for. */
	readonly finish: (outcome: QuickOpenOutcome) => void;
	/** Opens Go to Line with the text typed after its prefix. */
	readonly goToLine: (text: string) => void;
	/** The keys that go to what a prefix names. */
	readonly keysOf: (prefix: QuickOpenPrefix) => string | undefined;
	readonly searchActions: () => void;
	readonly texts: QuickOpenTexts;
}

function isPrefix(text: string): text is QuickOpenPrefix {
	return QUICK_OPEN_PREFIXES.some((prefix) => prefix === text);
}

/**
 * One open of Quick Open: VS Code's quick access, whose text's prefix names the session that finds
 * its rows. A `%` searches the files' text and a `?` lists the prefixes; a `>` hands over to Action
 * search and a `:` to Go to Line; a link opens, and any other text finds files.
 */
export class QuickOpenAccess {
	readonly #files: QuickOpenRun;
	readonly #options: QuickOpenAccessOptions;
	/** Set once the text named a session elsewhere, which the pick no longer finds rows for. */
	#handedOff = false;
	#search: QuickSearchRun | null = null;
	/** What the pick's field holds. */
	#text = '';

	constructor(options: QuickOpenAccessOptions) {
		this.#files = new QuickOpenRun(options);
		this.#options = options;
	}

	/** The text to find files by after another session's prefix; null while the files session shows. */
	get textForFiles(): string | null {
		return /^[%:?]/u.test(this.#text) ? this.#text.slice(1) : null;
	}

	/** Stops finding rows. */
	dispose(): void {
		this.#files.dispose();
		this.#search?.dispose();
	}

	/** The pick's provider: the rows for the text its field holds. */
	readonly provide = (
		text: string,
		show: (update: QuickOpenUpdate) => void,
		signal: AbortSignal,
	): void => {
		if (this.#handedOff) return;
		this.#text = text;
		const { canGoToLine, goToLine, keysOf, searchActions, texts } = this.#options;
		if (text.startsWith('>')) {
			this.#handOff(signal, searchActions, false);
			return;
		}
		if (text.startsWith(':') && canGoToLine()) {
			this.#handOff(signal, () => goToLine(text.slice(1)), true);
			return;
		}
		if (text.startsWith('%')) {
			this.#files.stop();
			this.#search ??= new QuickSearchRun(this.#options);
			this.#search.provide(this.#pattern, show, signal);
			return;
		}
		this.#search?.stop();
		if (text.startsWith('?')) {
			const typed = text.slice(1);
			// A prefix typed after the help's goes there with the prefix alone, as VS Code's does.
			if (typed !== '' && isPrefix(typed)) {
				this.provide(typed, (update) => show({ ...update, text: typed }), signal);
				return;
			}
			this.#files.stop();
			show({
				entries: quickOpenHelpEntries(typed, texts, keysOf),
				placeholder: texts.helpPlaceholder,
			});
			return;
		}
		if (text.startsWith(':')) {
			this.#files.stop();
			show({ empty: texts.goToLineWithoutEditor, entries: [], keepActive: false });
			return;
		}
		const link = quickOpenLinkEntry(text, texts);
		if (link !== null) {
			this.#files.stop();
			show({ entries: [link] });
			return;
		}
		this.#files.provide(text, show, signal);
	};

	/** A press of a row's button. */
	readonly press = (value: QuickOpenValue, buttonId: string): void => {
		const { finish } = this.#options;
		if (value.kind === 'file' && buttonId === QUICK_OPEN_REMOVE_BUTTON) {
			if (value.source === 'history') this.#files.remove(value.resource);
		} else if (value.kind === 'found' && buttonId === QUICK_SEARCH_OPEN_BUTTON) {
			finish({ granted: false, kind: 'file', range: null, resource: value.resource });
		} else if (value.kind === 'found' && buttonId === QUICK_SEARCH_VIEW_BUTTON) {
			finish({ at: value.at, kind: 'search-view', pattern: this.#pattern });
		}
	};

	/** A press of the button at the field's end, which goes on in the Search view. */
	readonly pressField = (): void => {
		this.#options.finish({ at: null, kind: 'search-view', pattern: this.#pattern });
	};

	/** What choosing a row asks for; null for nothing. */
	outcomeOf(value: QuickOpenValue): QuickOpenOutcome | null {
		switch (value.kind) {
			case 'file':
				return {
					granted: value.source !== 'file',
					kind: 'file',
					range: this.#files.range,
					resource: value.resource,
				};
			case 'found':
				return { granted: false, kind: 'file', range: value.range, resource: value.resource };
			case 'link':
				return value.link === null ? null : { kind: 'link', link: value.link };
			case 'more':
				return { at: value.at, kind: 'search-view', pattern: this.#pattern };
			case 'prefix':
				return null;
		}
	}

	/** The text quick search finds. */
	get #pattern(): string {
		return this.#text.slice(1);
	}

	#handOff(signal: AbortSignal, next: () => void, replaces: boolean): void {
		this.#handedOff = true;
		this.#files.stop();
		this.#search?.stop();
		queueMicrotask(() => {
			if (signal.aborted) return;
			// Go to Line's field takes the pick's place; Action search opens once the pick has ended.
			if (!replaces) this.#options.end();
			next();
			if (!signal.aborted) this.#options.end();
		});
	}
}
