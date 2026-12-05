import { fileSearchMessages, type IntlShape } from '@orchbee/i18n';

import type { FileRecordStorage, FileResource, FileSessionRegistry } from '../../file-session';
import {
	EMPTY_QUICK_OPEN_HISTORY,
	forgetQuickOpenHistory,
	FuzzyItemComparer,
	QUICK_OPEN_HISTORY_LIMIT,
	readQuickOpenHistory,
	recordQuickOpenHistory,
	writeQuickOpenHistory,
	type QuickOpenHistory,
} from '../model';
import type { FileSearchOpenTexts } from '../text-search';
import type { QuickOpenEntry, QuickOpenUpdate, QuickOpenValue } from './quick-open-rows';
import { QuickOpenAccess, type QuickOpenOutcome, type QuickOpenTexts } from './QuickOpenAccess';
import { QuickOpenFileLists } from './QuickOpenFileLists';
import { QuickOpenFinder } from './QuickOpenFinder';
import type { QuickOpenPrefix } from './quick-open-help';

/** What Quick Open is asked for in a Workspace: a file, a link, or the text found in the Search view. */
export type FileQuickOpenChoice = QuickOpenOutcome & { readonly workspaceId: string };

/** The pick Quick Open shows its rows in: the Workbench's quick input. */
interface FileQuickOpenPicker {
	pick(request: {
		readonly entries: readonly QuickOpenEntry[];
		readonly onAcceptInBackground: (value: QuickOpenValue) => void;
		readonly onButton: (value: QuickOpenValue, buttonId: string) => void;
		readonly onFieldButton: () => void;
		readonly placeholder: string;
		readonly provide: (
			filter: string,
			show: (update: QuickOpenUpdate) => void,
			signal: AbortSignal,
		) => void;
		readonly signal: AbortSignal;
	}): Promise<
		{ readonly kind: 'accepted'; readonly value: QuickOpenValue } | { readonly kind: 'cancelled' }
	>;
}

interface FileQuickOpenOptions {
	/**
	 * The path of the file that a Workspace's overlay shows in its active tab, whose matches come first,
	 * or a new file's name; null for none.
	 */
	readonly activePath: (workspaceId: string) => string | null;
	/** Whether Go to Line would open now, which a typed `:` hands over to. */
	readonly canGoToLine: () => boolean;
	/** Opens Go to Line with the text typed after its prefix. */
	readonly goToLine: (text: string) => void;
	/** The keys that go to what a prefix names, as the person reads them. */
	readonly keysOf: (prefix: QuickOpenPrefix) => string | undefined;
	/** The text a Workspace's open tabs hold, unsaved edits included. */
	readonly openTexts: (workspaceId: string) => FileSearchOpenTexts;
	readonly picker: FileQuickOpenPicker;
	/** Opens Action search, which a typed `>` hands over to. */
	readonly searchActions: () => void;
	readonly sessions: FileSessionRegistry;
	readonly storage: FileRecordStorage | undefined;
	/** Whether a tab of a Workspace holds unsaved edits of a file. */
	readonly unsaved: (workspaceId: string, resource: FileResource) => boolean;
}

/** What Quick Open keeps of one Workspace between its opens. */
interface QuickOpenRecord {
	history: QuickOpenHistory;
	readonly lists: QuickOpenFileLists;
}

/**
 * VS Code's Go to File: Quick Open for one Workbench. Each Workspace has a history of the files its
 * overlay showed, kept on this device, and the file lists its last opens made. A Workspace's file
 * session is held only while its Quick Open shows.
 */
export class FileQuickOpen {
	/** The latest open, while it shows. */
	#access: QuickOpenAccess | null = null;
	/** The Workspaces the window listed last, whose disappearance drops what the device keeps. */
	#listed: ReadonlySet<string> = new Set();
	readonly #options: FileQuickOpenOptions;
	readonly #records = new Map<string, QuickOpenRecord>();
	/** The files each Workspace's overlay showed in this run, the most recent first. */
	readonly #shown = new Map<string, readonly FileResource[]>();

	constructor(options: FileQuickOpenOptions) {
		this.#options = options;
	}

	/** Whether a Quick Open shows, which its navigate keys move through. */
	showing(): boolean {
		return this.#access !== null;
	}

	/**
	 * The text to find files by after the prefix of the session that shows, which its navigate keys
	 * leave; null while the files session shows.
	 */
	textForFiles(): string | null {
		return this.#access?.textForFiles ?? null;
	}

	/**
	 * Shows Quick Open for a Workspace and answers what it is asked for, or null once it closes
	 * without anything or the signal aborts. What it is asked for in the background goes to
	 * `openInBackground`, and Quick Open stays.
	 */
	async show(
		workspaceId: string,
		intl: IntlShape,
		openInBackground: (choice: FileQuickOpenChoice) => void,
		signal?: AbortSignal,
	): Promise<FileQuickOpenChoice | null> {
		if (signal?.aborted === true) return null;
		const { activePath, openTexts, picker, sessions, unsaved } = this.#options;
		const { canGoToLine, goToLine, keysOf, searchActions } = this.#options;
		const record = this.#record(workspaceId);
		const hold = sessions.hold(workspaceId);
		const ended = new AbortController();
		const end = (): void => ended.abort();
		signal?.addEventListener('abort', end, { once: true });
		// What a button asked for, which ends the pick.
		const asked: { outcome: QuickOpenOutcome | null } = { outcome: null };
		const access = new QuickOpenAccess({
			activePath: () => activePath(workspaceId),
			canGoToLine,
			comparer: new FuzzyItemComparer(intl.locale),
			end,
			finish: (outcome) => {
				asked.outcome = outcome;
				end();
			},
			goToLine,
			keysOf,
			openTexts: openTexts(workspaceId),
			searchActions,
			session: hold.session,
			texts: quickOpenTexts(intl),
			unsaved: (resource) => unsaved(workspaceId, resource),
			workspace: {
				history: () => record.history,
				keep: (history) => {
					record.history = history;
					writeQuickOpenHistory(this.#options.storage, workspaceId, history);
				},
				lists: record.lists,
			},
		});
		this.#access = access;
		try {
			const outcome = await picker.pick({
				entries: [],
				onAcceptInBackground: (value) => {
					const chosen = access.outcomeOf(value);
					if (chosen !== null) openInBackground({ ...chosen, workspaceId });
				},
				onButton: access.press,
				onFieldButton: access.pressField,
				placeholder: intl.formatMessage(fileSearchMessages.placeholder),
				provide: access.provide,
				signal: ended.signal,
			});
			const accepted = outcome.kind === 'accepted' ? access.outcomeOf(outcome.value) : null;
			const chosen = asked.outcome ?? accepted;
			return chosen === null ? null : { ...chosen, workspaceId };
		} finally {
			if (this.#access === access) this.#access = null;
			signal?.removeEventListener('abort', end);
			access.dispose();
			hold.release();
		}
	}

	/**
	 * Quick Open's file search for another surface, as Search's Files, over the lists Quick Open keeps
	 * for the Workspace; it holds the Workspace's file session until it is disposed, and `moved` hears
	 * of each move of the root.
	 */
	finder(workspaceId: string, locale: string, moved: () => void): QuickOpenFinder {
		return new QuickOpenFinder({
			comparer: new FuzzyItemComparer(locale),
			hold: this.#options.sessions.hold(workspaceId),
			lists: this.#record(workspaceId).lists,
			moved,
		});
	}

	/** The files of a Workspace's history, the most recently opened first. */
	recent(workspaceId: string): readonly FileResource[] {
		return this.#record(workspaceId).history.entries;
	}

	/** The files the Workspace's overlay showed in this run, the most recent first. */
	shown(workspaceId: string): readonly FileResource[] {
		return this.#shown.get(workspaceId) ?? [];
	}

	/** A file the Workspace's overlay showed, which becomes its history's most recent. */
	record(workspaceId: string, resource: FileResource): void {
		const shown = this.#shown.get(workspaceId) ?? [];
		if (shown[0]?.key !== resource.key) {
			const others = shown.filter(({ key }) => key !== resource.key);
			this.#shown.set(workspaceId, [resource, ...others].slice(0, QUICK_OPEN_HISTORY_LIMIT));
		}
		const record = this.#record(workspaceId);
		const history = recordQuickOpenHistory(record.history, resource);
		if (history === record.history) return;
		record.history = history;
		writeQuickOpenHistory(this.#options.storage, workspaceId, history);
	}

	/**
	 * Keeps what Quick Open holds for the Workspaces the window lists; one that is gone has its lists
	 * dropped and its saved history forgotten.
	 */
	retain(workspaceIds: ReadonlySet<string>): void {
		const gone = new Set([...this.#listed].filter((workspaceId) => !workspaceIds.has(workspaceId)));
		this.#listed = new Set(workspaceIds);
		for (const workspaceId of this.#shown.keys()) {
			if (!workspaceIds.has(workspaceId)) this.#shown.delete(workspaceId);
		}
		for (const [workspaceId, record] of this.#records) {
			if (workspaceIds.has(workspaceId)) continue;
			record.lists.close();
			this.#records.delete(workspaceId);
			gone.add(workspaceId);
		}
		forgetQuickOpenHistory(this.#options.storage, [...gone]);
	}

	/** Drops every list, as when the Workbench goes. */
	dispose(): void {
		for (const record of this.#records.values()) record.lists.close();
		this.#records.clear();
	}

	#record(workspaceId: string): QuickOpenRecord {
		let record = this.#records.get(workspaceId);
		if (record === undefined) {
			record = {
				history:
					readQuickOpenHistory(this.#options.storage, workspaceId) ?? EMPTY_QUICK_OPEN_HISTORY,
				lists: new QuickOpenFileLists(),
			};
			this.#records.set(workspaceId, record);
		}
		return record;
	}
}

function quickOpenTexts(intl: IntlShape): QuickOpenTexts {
	return {
		descriptions: {
			'': intl.formatMessage(fileSearchMessages.quickOpenGoToFile),
			'%': intl.formatMessage(fileSearchMessages.quickOpenSearchText),
			':': intl.formatMessage(fileSearchMessages.quickOpenGoToLine),
			'::': intl.formatMessage(fileSearchMessages.quickOpenGoToOffset),
			'>': intl.formatMessage(fileSearchMessages.quickOpenSearchActions),
		},
		enterTerm: intl.formatMessage(fileSearchMessages.quickSearchEnterTerm),
		fileResults: intl.formatMessage(fileSearchMessages.fileResults),
		fileResultsTruncated: intl.formatMessage(fileSearchMessages.fileResultsTruncated),
		goToLineWithoutEditor: intl.formatMessage(fileSearchMessages.goToLineWithoutEditor),
		helpPlaceholder: intl.formatMessage(fileSearchMessages.quickOpenHelpPlaceholder),
		helpRow: (prefix, description) =>
			intl.formatMessage(fileSearchMessages.quickOpenHelpRow, { description, prefix }),
		invalidLink: intl.formatMessage(fileSearchMessages.quickOpenInvalidLink),
		invalidLinkDescription: intl.formatMessage(fileSearchMessages.quickOpenInvalidLinkDescription),
		match: (line, column, text) =>
			intl.formatMessage(fileSearchMessages.quickSearchMatch, { column, line, text }),
		more: intl.formatMessage(fileSearchMessages.quickSearchMore),
		moreFiles: intl.formatMessage(fileSearchMessages.quickSearchMoreFiles),
		noResults: intl.formatMessage(fileSearchMessages.noResults),
		noResultsTruncated: intl.formatMessage(fileSearchMessages.noResultsTruncated),
		openFile: intl.formatMessage(fileSearchMessages.quickSearchOpenFile),
		openInSearchView: intl.formatMessage(fileSearchMessages.quickSearchOpenInSearchView),
		openLink: intl.formatMessage(fileSearchMessages.quickOpenOpenLink),
		placeholder: intl.formatMessage(fileSearchMessages.quickSearchPlaceholder),
		recentlyOpened: intl.formatMessage(fileSearchMessages.recentlyOpened),
		removeFromHistory: intl.formatMessage(fileSearchMessages.removeFromHistory),
		searchFailed: intl.formatMessage(fileSearchMessages.searchFailed),
		unsaved: (name) => intl.formatMessage(fileSearchMessages.unsavedEntry, { name }),
	};
}
