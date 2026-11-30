import type { FileOverlayReplacePreviews } from '../../file-overlay';
import type { SearchViewReplacePreviewSource, SearchViewReplacePreviews } from '../../file-search';
import type { WorkbenchWorkspaceTabs } from './useWorkbenchFileOverlay';

interface ProvidedSource {
	/** The source's generation as the previews last followed it. */
	generation: number;
	readonly source: SearchViewReplacePreviewSource;
	readonly stop: () => void;
}

/**
 * One Workspace's replace previews, as VS Code's follow its search model: what the Search view
 * would replace in the Workspace's files, which the previews in its overlay show. A preview closes
 * once its file leaves the results, a new search starts or the results go, as VS Code's closes with
 * its file match.
 */
export class WorkbenchReplacePreviews
	implements FileOverlayReplacePreviews, SearchViewReplacePreviews
{
	readonly #listeners = new Set<() => void>();
	#provided: ProvidedSource | null = null;
	readonly #tabs: () => WorkbenchWorkspaceTabs;

	constructor(tabs: () => WorkbenchWorkspaceTabs) {
		this.#tabs = tabs;
	}

	provide(source: SearchViewReplacePreviewSource): () => void {
		this.#provided?.stop();
		const provided: ProvidedSource = {
			generation: source.generation(),
			source,
			stop: source.subscribe(() => this.#changed()),
		};
		this.#provided = provided;
		this.#changed();
		return () => {
			if (this.#provided !== provided) return;
			provided.stop();
			this.#provided = null;
			this.#changed();
		};
	}

	replaced(key: string, text: string): string | null {
		return this.#provided?.source.replaced(key, text) ?? null;
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	dispose(): void {
		this.#provided?.stop();
		this.#provided = null;
		this.#listeners.clear();
	}

	#changed(): void {
		this.#closeGone();
		for (const listener of this.#listeners) listener();
	}

	/** Closes the previews of the files the results no longer show, and all of them for new ones. */
	#closeGone(): void {
		const provided = this.#provided;
		let restarted = false;
		if (provided !== null) {
			const generation = provided.source.generation();
			restarted = generation !== provided.generation;
			provided.generation = generation;
		}
		const tabs = this.#tabs();
		const ids: string[] = [];
		let files: ReadonlySet<string> | null = null;
		for (const tab of tabs.store.state.getState().tabs.tabs) {
			const { input } = tab;
			if (input.kind !== 'change' || input.right.kind !== 'replace') continue;
			files ??= provided === null || restarted ? new Set() : provided.source.files();
			if (!files.has(input.right.resource.key)) ids.push(tab.id);
		}
		if (ids.length > 0) tabs.dispatch({ ids, type: 'tabs-discarded' });
	}
}
