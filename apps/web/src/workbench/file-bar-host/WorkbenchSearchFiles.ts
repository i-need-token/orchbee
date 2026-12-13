import type {
	ActionDisposable,
	ActionRuntime,
	ActionScope,
	UnboundActionInvocation,
} from '@orchbee/actions';

import { FILE_OVERLAY_ACTION_IDS } from '../../file-overlay';
import type { FileResource } from '../../file-session';
import {
	extractQuickOpenRange,
	foundFileToOpen,
	type FileQuickOpen,
	type QuickOpenFinder,
	type QuickOpenFound,
	type QuickOpenFoundFile,
	type QuickOpenRange,
} from '../../file-search';
import { WORKBENCH_SEARCH_FILTERS } from '../types/workbench-search';
import type {
	WorkbenchSearchProvider,
	WorkbenchSearchProviderResult,
	WorkbenchSearchProviderSection,
} from '../types/workbench-search-provider';

/** How many files Search lists for a text at most; past them it says that it lists only the first. */
const FILES_LIMIT = 200;

interface WorkbenchSearchFilesOptions {
	/** The file the shown overlay's active tab shows, which Recent leaves out; null for none. */
	readonly currentFile: () => FileResource | null;
	/** What Search calls the files, as its lines about them name them. */
	readonly label: string;
	readonly locale: string;
	readonly quickOpen: FileQuickOpen;
	readonly runtime: ActionRuntime;
	readonly scope: ActionScope;
	/** The shown Workspace, whose files Search finds. */
	readonly workspaceId: string;
}

/**
 * A text's file part's answer, which every request for that part shares, as Search's filters and
 * the lines typed after it do.
 */
interface FilesAnswer {
	readonly controller: AbortController;
	readonly found: Promise<QuickOpenFound>;
	readonly text: string;
}

/** A text's file part, which its files match, and the line typed after it, where they open. */
interface FilesPart {
	readonly range: QuickOpenRange | null;
	readonly text: string;
}

/**
 * Search's Files: the files of the shown Workspace a text finds, by Quick Open's search, each opening
 * in the overlay with the keys there; before any text, the files the overlay showed in this run. As
 * in VS Code's Quick Open, a line typed after the file part, as `:12`, is where the chosen file
 * opens, and a path typed as the file part names its file, which comes first, wholly highlighted;
 * that file and one the overlay showed open even outside the root. Search answers each file part
 * once, whichever filter asks, and again only once the root moves or a failed search is retried.
 * From the first text, or the first file it lists, it holds the Workspace's file session until
 * Search closes, so a Search that lists no file costs nothing.
 */
export class WorkbenchSearchFiles implements WorkbenchSearchProvider {
	readonly filters = WORKBENCH_SEARCH_FILTERS;
	readonly id = 'files';
	readonly kind = 'files';
	readonly label: string;
	readonly resultLimit = FILES_LIMIT;
	#answer: FilesAnswer | null = null;
	#finder: QuickOpenFinder | null = null;
	readonly #listeners = new Set<() => void>();
	readonly #options: WorkbenchSearchFilesOptions;

	constructor(options: WorkbenchSearchFilesOptions) {
		this.#options = options;
		this.label = options.label;
	}

	subscribe(listener: () => void): ActionDisposable {
		this.#listeners.add(listener);
		let disposed = false;
		return {
			dispose: () => {
				if (disposed) return;
				disposed = true;
				this.#listeners.delete(listener);
				if (this.#listeners.size > 0) return;
				this.#forget();
				this.#finder?.dispose();
				this.#finder = null;
			},
		};
	}

	async getDefaultSections(
		_context: unknown,
		signal: AbortSignal,
	): Promise<readonly WorkbenchSearchProviderSection[]> {
		const { quickOpen, workspaceId } = this.#options;
		const shown = quickOpen.shown(workspaceId);
		const finder = shown.length === 0 ? null : this.#held();
		if (finder === null) return [];
		const files = await finder.describe(shown, signal);
		return signal.aborted ? [] : this.#sections(files, false, null);
	}

	async search(
		query: string,
		_context: unknown,
		signal: AbortSignal,
	): Promise<readonly WorkbenchSearchProviderSection[]> {
		// VS Code's Quick Open takes a line typed after the file part off before it finds files.
		const { filter: text, range } = extractQuickOpenRange(query.trim());
		const finder = text.trim() === '' ? null : this.#held();
		if (finder === null) return [];
		if (this.#answer?.text !== text) {
			this.#forget();
			const controller = new AbortController();
			this.#answer = { controller, found: finder.find(text, FILES_LIMIT, controller.signal), text };
		}
		const answer = this.#answer;
		const found = await unlessAborted(answer.found, signal);
		if (found === null) return [];
		if (found.kind === 'failed') {
			// A failed search runs again when its text is asked for again, as Retry asks.
			if (this.#answer === answer) this.#answer = null;
			throw new Error(`Search could not find files: ${found.error.code}`);
		}
		return this.#sections(found.files, found.limited, { range, text });
	}

	/** The finder while Search shows, made at its first need; null once Search closed. */
	#held(): QuickOpenFinder | null {
		if (this.#listeners.size === 0) return null;
		const { locale, quickOpen, workspaceId } = this.#options;
		this.#finder ??= quickOpen.finder(workspaceId, locale, () => this.#moved());
		return this.#finder;
	}

	/** Drops the answer held, which a later text or a moved root no longer wants. */
	#forget(): void {
		this.#answer?.controller.abort();
		this.#answer = null;
	}

	/** The root moved, so the files found before may be gone; Search asks for its text again. */
	#moved(): void {
		this.#forget();
		for (const listener of this.#listeners) listener();
	}

	/** The files' section; for the files a text found, `part` is that text's file part and line. */
	#sections(
		files: readonly QuickOpenFoundFile[],
		limited: boolean,
		part: FilesPart | null,
	): readonly WorkbenchSearchProviderSection[] {
		const open = this.#openFileAction();
		if (open === null) return [];
		const { currentFile, runtime, workspaceId } = this.#options;
		const current = currentFile()?.key;
		const results = files.flatMap((file): readonly WorkbenchSearchProviderResult[] => {
			// VS Code's Quick Open opens a pinned editor and focuses it, at the line typed after the
			// file's name; what it does not find itself, a path typed or a file opened before, it opens
			// wherever it lies.
			const prepared = runtime.prepareInvocation(open, {
				...foundFileToOpen(file.resource),
				focus: true,
				grant: file.source === 'file' ? undefined : 'quick-open',
				preview: false,
				selection: part?.range ?? undefined,
				workspaceId,
			});
			if (prepared === null) return [];
			return [
				{
					availability: prepared.availability,
					...(file.resource.key === current ? { current: true } : {}),
					...(file.folder === '' ? {} : { description: file.folder }),
					icon: { kind: 'file', name: file.name, path: file.resource.path },
					id: `${workspaceId}:${file.resource.key}`,
					invocation: { kind: 'ready', prepared: prepared.invocation },
					keywords: [],
					label: file.name,
					...(file.source === 'typed' ? { named: true } : {}),
					path: file.path,
				},
			];
		});
		return [
			{
				id: 'files',
				label: this.label,
				limited,
				order: 0,
				...(part === null ? {} : { query: part.text }),
				results,
			},
		];
	}

	/** The overlay's Open File, offered without its file, which each file found is bound to. */
	#openFileAction(): UnboundActionInvocation | null {
		const { runtime, scope } = this.#options;
		const found = runtime
			.discover({ scope, source: 'command-surface' })
			.find((result) => result.descriptor.id === FILE_OVERLAY_ACTION_IDS.openFile);
		return found?.kind === 'requires-input' ? found.invocation : null;
	}
}

/** What a promise settles to, or null as soon as the signal aborts. */
function unlessAborted<T>(promise: Promise<T>, signal: AbortSignal): Promise<T | null> {
	if (signal.aborted) return Promise.resolve(null);
	return new Promise<T | null>((resolve, reject) => {
		const onAbort = (): void => resolve(null);
		signal.addEventListener('abort', onAbort, { once: true });
		promise.then(
			(value) => {
				signal.removeEventListener('abort', onAbort);
				resolve(value);
			},
			(error: unknown) => {
				signal.removeEventListener('abort', onAbort);
				reject(error instanceof Error ? error : new Error(String(error)));
			},
		);
	});
}
