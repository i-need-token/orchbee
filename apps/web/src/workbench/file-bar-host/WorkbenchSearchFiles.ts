import type {
	ActionDisposable,
	ActionRuntime,
	ActionScope,
	UnboundActionInvocation,
} from '@orchbee/actions';

import { FILE_OVERLAY_ACTION_IDS } from '../../file-overlay';
import type { FileResource } from '../../file-session';
import {
	foundFileToOpen,
	type FileQuickOpen,
	type QuickOpenFinder,
	type QuickOpenFound,
	type QuickOpenFoundFile,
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

/** A text's answer, which every request for that text shares, as Search's filters do. */
interface FilesAnswer {
	readonly controller: AbortController;
	readonly found: Promise<QuickOpenFound>;
	readonly text: string;
}

/**
 * Search's Files: the files of the shown Workspace a text finds, by Quick Open's search, each opening
 * in the overlay with the keys there; before any text, the files the overlay showed in this run.
 * Search answers each text once, whichever filter asks, and again only once the root moves or a
 * failed search is retried. From the first text, or the first file it lists, it holds the
 * Workspace's file session until Search closes, so a Search that lists no file costs nothing.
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
		return signal.aborted ? [] : this.#sections(files, false);
	}

	async search(
		query: string,
		_context: unknown,
		signal: AbortSignal,
	): Promise<readonly WorkbenchSearchProviderSection[]> {
		const text = query.trim();
		const finder = text === '' ? null : this.#held();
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
		return this.#sections(found.files, found.limited);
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

	#sections(
		files: readonly QuickOpenFoundFile[],
		limited: boolean,
	): readonly WorkbenchSearchProviderSection[] {
		const open = this.#openFileAction();
		if (open === null) return [];
		const { currentFile, runtime, workspaceId } = this.#options;
		const current = currentFile()?.key;
		const results = files.flatMap((file): readonly WorkbenchSearchProviderResult[] => {
			// VS Code's Quick Open opens a pinned editor and focuses it.
			const prepared = runtime.prepareInvocation(open, {
				...foundFileToOpen(file.resource),
				focus: true,
				preview: false,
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
					path: file.path,
				},
			];
		});
		return [{ id: 'files', label: this.label, limited, order: 0, results }];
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
