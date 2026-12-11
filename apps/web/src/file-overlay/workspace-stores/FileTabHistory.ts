import type { CodeEditorSelectionChange } from '../../code-editor';
import type { FilePathRules } from '../../file-session';
import type { FileTextRange } from '../file-overlay-actions';
import { fileTabId, fileTabMoves, fileTabsWithin, type FileTabMove, type FileTabs } from '../model';
import { FileTabPlaces, type FileTabPlace } from './FileTabPlaces';

/** Whether a closed tab's places stay, as VS Code opens again the file of an editor that is gone. */
function isFilePlace({ input: { kind } }: Pick<FileTabPlace, 'input'>): boolean {
	return kind === 'file' || kind === 'search-file';
}

/**
 * Where the person was in one Workspace's overlay, which Go Back and Go Forward return to, and where
 * they edited last, as VS Code's editor history keeps them: each tab they showed, and within one each
 * selection they moved far from. A file's places outlive its tab, until the file is deleted.
 */
export class FileTabHistory {
	readonly #edits = new FileTabPlaces();
	readonly #places = new FileTabPlaces();
	#tabs: FileTabs;
	/** The place Go Back or Go Forward is showing, which is not one more the person got to. */
	#showing: FileTabPlace | null = null;

	constructor(tabs: FileTabs) {
		this.#tabs = tabs;
		this.#activated();
	}

	/** Follows the Workspace's tabs, which show another one, or lost some. */
	follow(tabs: FileTabs): void {
		const before = this.#tabs;
		this.#tabs = tabs;
		const left = new Map(tabs.tabs.map((tab) => [tab.id, tab]));
		const gone = new Set<string>();
		for (const tab of before.tabs) {
			const now = left.get(tab.id);
			const lost = now === undefined ? !isFilePlace(tab) : now.deleted && !tab.deleted;
			if (lost) gone.add(tab.id);
		}
		if (gone.size > 0) this.#remove(({ id }) => gone.has(id));
		if (tabs.activeId !== before.activeId) this.#activated();
	}

	/** Hears what the active tab's text editor selects now, or a diff's right side, and why. */
	selected(tabId: string, selection: FileTextRange, change: CodeEditorSelectionChange): void {
		const { activeId, tabs } = this.#tabs;
		const tab = tabs.find((each) => each.id === tabId);
		if (tab === undefined || tabId !== activeId) return;
		const { input, machine, terminal } = tab;
		const place = { id: tabId, input, machine, selection, terminal };
		if (this.#showing?.id === tabId) {
			this.#showing = null;
			this.#places.arrive(place);
		} else {
			this.#places.note(place, change);
		}
		if (change === 'edit') this.#edits.note(place, change);
	}

	/** Whether Go Back, or Go Forward, has a place to show. */
	canGo(direction: 'back' | 'forward'): boolean {
		return this.#places.has(direction === 'back' ? -1 : 1);
	}

	/** Goes to the place that Go Back, or Go Forward, is to show; null for none. */
	go(direction: 'back' | 'forward'): FileTabPlace | null {
		const place = this.#places.go(direction === 'back' ? -1 : 1);
		if (place !== null) this.#showing = place;
		return place;
	}

	/** The place Go to Last Edit Location is to show; null before an edit. */
	lastEdit(): FileTabPlace | null {
		return this.#edits.latest();
	}

	/**
	 * Forgets the places in files deleted from within Orchbee, at or below these paths on `machine`,
	 * where that is not the Workspace's.
	 */
	deleted(paths: readonly string[], rules: FilePathRules, machine: string | undefined): void {
		this.#remove(
			(place) =>
				isFilePlace(place) &&
				place.machine === machine &&
				fileTabsWithin([place], paths, rules).length > 0,
		);
	}

	/** Follows files moved or renamed from within Orchbee on `machine`, where that is not the Workspace's. */
	moved(moves: readonly FileTabMove[], rules: FilePathRules, machine: string | undefined): void {
		const replaced = (place: FileTabPlace): FileTabPlace => {
			const input =
				place.machine === machine ? fileTabMoves([place], moves, rules)[0]?.input : undefined;
			return input === undefined ? place : { ...place, id: fileTabId(input, machine), input };
		};
		this.#edits.replace(replaced);
		this.#places.replace(replaced);
	}

	#remove(removed: (place: FileTabPlace) => boolean): void {
		this.#edits.remove(removed);
		this.#places.remove(removed);
	}

	#activated(): void {
		const { activeId, tabs } = this.#tabs;
		const tab = tabs.find(({ id }) => id === activeId);
		const showing = this.#showing;
		if (tab === undefined) {
			this.#showing = null;
			this.#places.arrive(null);
			return;
		}
		const { id, input, machine, terminal } = tab;
		const place = { id, input, machine, selection: null, terminal };
		if (showing?.id !== tab.id) {
			this.#showing = null;
			this.#places.note(place, 'other');
			return;
		}
		this.#places.arrive(place);
		// Without a selection to show, the place shows with its tab.
		if (showing.selection === null) this.#showing = null;
	}
}
