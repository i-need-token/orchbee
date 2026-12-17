import type { FileGrantSource } from '../../file-session';
import type { FileTextRange } from '../file-overlay-actions';
import { filePreviewOf, type FilePreview } from '../file-previews';
import type { FileTabInput } from '../file-tab-inputs';
import { fileTabId, type FileTabChosenEditor } from '../model';

/** An editor that an open chose for a file's tab. */
export type FileTabEditor = FileTabChosenEditor | FilePreview;

/** What an open asks of its tab beyond showing the file, by the open Action's names. */
interface FileTabAsk {
	readonly acceptConflicts?: 'current' | 'incoming' | undefined;
	readonly cursors?: readonly FileTextRange[] | undefined;
	readonly editor?: Exclude<FileTabEditor, 'markdown-preview'> | undefined;
	readonly grant?: FileGrantSource | undefined;
	/** Leaves the view where it is while the selection shows in it, as VS Code's Go Back does. */
	readonly keepView?: boolean | undefined;
	/** Shows the tab's Markdown preview, from this place of the document on. */
	readonly markdownPreview?: FileTabMarkdownStart | undefined;
	readonly selection?: FileTextRange | undefined;
}

/** Where a link opens a Markdown preview: at a place of the document, or null where it was left. */
interface FileTabMarkdownStart {
	readonly fragment: string | null;
}

/**
 * Ranges for a tab's editor to go to once it shows the tab's file: a text editor selects them, and a
 * diff shows the first one's first line in the middle.
 */
export interface FileTabSelection {
	/** At least one; the first is the primary. */
	readonly ranges: readonly FileTextRange[];
	/** Tells one ask from the next, so the same ranges asked again are gone to again. */
	readonly serial: number;
	/**
	 * Whether the first range shows in the middle: `center-outside` only while the view does not show
	 * it, and `keep` never.
	 */
	readonly view: 'center' | 'center-outside' | 'keep';
}

/**
 * What opens asked of their tabs beyond showing the file, kept with the Workspace's overlay until
 * the tabs' content takes it: the gesture that admits a file outside the root, and the encoding a
 * Save As wrote the file in, taken as the tab first holds its document, the side of its merge
 * conflicts to accept, the editor to show it in and where its Markdown preview starts, and where its
 * editor goes, taken once the editor shows the file. The overlay holds each only while its tab is
 * open.
 */
export class FileTabOpenings {
	readonly #conflicts = new Map<string, 'current' | 'incoming'>();
	readonly #editors = new Map<string, FileTabEditor>();
	readonly #encodings = new Map<string, string>();
	readonly #grants = new Map<string, FileGrantSource>();
	readonly #listeners = new Set<() => void>();
	readonly #markdownFragments = new Map<string, string>();
	readonly #selections = new Map<string, FileTabSelection>();
	#serial = 0;

	/**
	 * Notes what an open asks of the tab it opens, of `input` on `machine` where that is not the
	 * Workspace's, before the open reaches the tabs. An open at a place of the text, or that edits it,
	 * shows the text of a file that opens in a preview otherwise.
	 */
	note(
		input: FileTabInput,
		machine: string | undefined,
		{
			acceptConflicts,
			cursors,
			editor,
			grant,
			keepView = false,
			markdownPreview,
			selection,
		}: FileTabAsk,
	): void {
		const tabId = fileTabId(input, machine);
		if (grant !== undefined) this.#grants.set(tabId, grant);
		if (acceptConflicts !== undefined) this.#conflicts.set(tabId, acceptConflicts);
		const ranges = cursors ?? (selection === undefined ? undefined : [selection]);
		const previewed = input.kind === 'file' && filePreviewOf(input.resource.path) !== null;
		const ofText = ranges !== undefined || acceptConflicts !== undefined;
		const asked = markdownPreview === undefined ? editor : 'markdown-preview';
		const chosen = asked ?? (previewed && ofText ? 'text-editor' : undefined);
		if (chosen !== undefined && input.kind === 'file') this.#editors.set(tabId, chosen);
		const fragment = markdownPreview?.fragment ?? null;
		if (fragment !== null) this.#markdownFragments.set(tabId, fragment);
		if (ranges !== undefined) {
			this.#serial += 1;
			const view = keepView ? 'center-outside' : 'center';
			this.#selections.set(tabId, {
				ranges,
				serial: this.#serial,
				view: cursors === undefined ? view : 'keep',
			});
		}
		if (
			acceptConflicts !== undefined ||
			chosen !== undefined ||
			fragment !== null ||
			ranges !== undefined
		) {
			this.#notify();
		}
	}

	/**
	 * Notes that the tab opens the file a Save As wrote, which the backend admits as the Save As
	 * destination and its text document reads in the encoding it was written in; null where Save As
	 * copied an image.
	 */
	noteSavedAs(input: FileTabInput, machine: string | undefined, encoding: string | null): void {
		const tabId = fileTabId(input, machine);
		this.#grants.set(tabId, 'save-as');
		if (encoding !== null) this.#encodings.set(tabId, encoding);
	}

	/** The gesture that admits the tab's file, once; null for the tree's. */
	takeGrant(tabId: string): FileGrantSource | null {
		const grant = this.#grants.get(tabId) ?? null;
		this.#grants.delete(tabId);
		return grant;
	}

	/** The side of its conflicts that the tab's text is to accept, once; null for none. */
	takeConflicts(tabId: string): 'current' | 'incoming' | null {
		const side = this.#conflicts.get(tabId) ?? null;
		this.#conflicts.delete(tabId);
		return side;
	}

	/** The editor the tab is to show its file in, once; null for the one it shows it in already. */
	takeEditor(tabId: string): FileTabEditor | null {
		const editor = this.#editors.get(tabId) ?? null;
		this.#editors.delete(tabId);
		return editor;
	}

	/** The place of its document that the tab's Markdown preview is to start at; null for none. */
	markdownFragment(tabId: string): string | null {
		return this.#markdownFragments.get(tabId) ?? null;
	}

	/** Hears that the tab's Markdown preview started where it was asked to. */
	markdownStarted(tabId: string): void {
		this.#markdownFragments.delete(tabId);
	}

	/** The encoding a Save As wrote the tab's file in, once; null when the backend detects one. */
	takeEncoding(tabId: string): string | null {
		const encoding = this.#encodings.get(tabId) ?? null;
		this.#encodings.delete(tabId);
		return encoding;
	}

	/** Where the tab's editor is still to go; null for nowhere. */
	selection(tabId: string): FileTabSelection | null {
		return this.#selections.get(tabId) ?? null;
	}

	/** Hears that the tab's editor took the selection with this serial. */
	revealed(tabId: string, serial: number): void {
		if (this.#selections.get(tabId)?.serial !== serial) return;
		this.#selections.delete(tabId);
		this.#notify();
	}

	/** Drops what was asked of tabs no longer open. */
	retain(tabIds: ReadonlySet<string>): void {
		for (const asked of [
			this.#conflicts,
			this.#editors,
			this.#encodings,
			this.#grants,
			this.#markdownFragments,
		]) {
			for (const tabId of asked.keys()) if (!tabIds.has(tabId)) asked.delete(tabId);
		}
		let dropped = false;
		for (const tabId of this.#selections.keys()) {
			if (tabIds.has(tabId)) continue;
			this.#selections.delete(tabId);
			dropped = true;
		}
		if (dropped) this.#notify();
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	#notify(): void {
		for (const listener of this.#listeners) listener();
	}
}
