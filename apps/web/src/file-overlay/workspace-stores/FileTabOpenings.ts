import type { FileGrantSource } from '../../file-session';
import type { FileTextRange } from '../file-overlay-actions';
import type { FileTabInput } from '../file-tab-inputs';
import { fileTabId } from '../model';

/**
 * A range for a tab's editor to reveal once it shows the tab's file: a text editor selects it, and a
 * diff shows its first line in the middle.
 */
export interface FileTabSelection {
	readonly range: FileTextRange;
	/** Tells one ask from the next, so the same range asked again reveals again. */
	readonly serial: number;
}

/**
 * What opens asked of their tabs beyond showing the file, kept with the Workspace's overlay until
 * the tabs' content takes it: the gesture that admits a file outside the root, and the encoding a
 * Save As wrote the file in, taken as the tab first holds its document, and where its editor goes,
 * taken once the editor shows the file. The overlay holds each only while its tab is open.
 */
export class FileTabOpenings {
	readonly #encodings = new Map<string, string>();
	readonly #grants = new Map<string, FileGrantSource>();
	readonly #listeners = new Set<() => void>();
	readonly #selections = new Map<string, FileTabSelection>();
	#serial = 0;

	/** Notes what an open asks of the tab it opens, before the open reaches the tabs. */
	note(input: FileTabInput, grant: FileGrantSource | null, range: FileTextRange | null): void {
		const tabId = fileTabId(input);
		if (grant !== null) this.#grants.set(tabId, grant);
		if (range === null) return;
		this.#serial += 1;
		this.#selections.set(tabId, { range, serial: this.#serial });
		this.#notify();
	}

	/**
	 * Notes that the tab opens the file a Save As wrote, which the backend admits as the Save As
	 * destination and its text document reads in the encoding it was written in.
	 */
	noteSavedAs(input: FileTabInput, encoding: string): void {
		const tabId = fileTabId(input);
		this.#grants.set(tabId, 'save-as');
		this.#encodings.set(tabId, encoding);
	}

	/** The gesture that admits the tab's file, once; null for the tree's. */
	takeGrant(tabId: string): FileGrantSource | null {
		const grant = this.#grants.get(tabId) ?? null;
		this.#grants.delete(tabId);
		return grant;
	}

	/** The encoding a Save As wrote the tab's file in, once; null when the backend detects one. */
	takeEncoding(tabId: string): string | null {
		const encoding = this.#encodings.get(tabId) ?? null;
		this.#encodings.delete(tabId);
		return encoding;
	}

	/** The range the tab's editor is still to reveal; null for none. */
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
		for (const tabId of this.#grants.keys()) if (!tabIds.has(tabId)) this.#grants.delete(tabId);
		for (const tabId of this.#encodings.keys()) {
			if (!tabIds.has(tabId)) this.#encodings.delete(tabId);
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
