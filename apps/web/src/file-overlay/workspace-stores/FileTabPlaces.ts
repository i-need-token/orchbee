import type { CodeEditorSelectionChange } from '../../code-editor';
import type { FileTextRange } from '../file-overlay-actions';
import type { FileTabInput } from '../file-tab-inputs';

/** A tab, and what its editor selects. */
export interface FileTabPlace {
	readonly id: string;
	readonly input: FileTabInput;
	/** The machine of its tab's files where that is not the Workspace's. */
	readonly machine?: string | undefined;
	/** Null for a tab without a text editor, and for one whose editor does not show yet. */
	readonly selection: FileTextRange | null;
	/** The terminal whose files its tab showed; absent for the Workspace's own. */
	readonly terminal?: string | undefined;
}

/** How many places VS Code's editor history keeps, dropping the oldest first. */
const MAXIMUM_PLACES = 50;

/** How many lines a selection moves before VS Code's editor history keeps where it was. */
const FAR_LINES = 10;

/** Whether VS Code keeps the place the person was at last as they get to `next`. */
function leaves(
	last: FileTabPlace | null,
	next: FileTabPlace,
	change: CodeEditorSelectionChange,
): boolean {
	if (last === null || last.id !== next.id) return true;
	if (last.selection === null || next.selection === null) return true;
	const lines = Math.abs(next.selection.startLineNumber - last.selection.startLineNumber);
	return lines >= FAR_LINES || (change === 'navigation' && lines > 0);
}

/** Whether a place says no more than one beside it in the history, which then stands for both. */
function stands(place: FileTabPlace, beside: FileTabPlace): boolean {
	if (place.id !== beside.id) return false;
	if (place.selection === null) return true;
	return place.selection.startLineNumber === beside.selection?.startLineNumber;
}

/** One of VS Code's editor history stacks: places in the order a person was at them. */
export class FileTabPlaces {
	#current = -1;
	#last: FileTabPlace | null = null;
	#places: readonly FileTabPlace[] = [];

	/** Notes that the person got to a place, which drops the places they went back from. */
	note(place: FileTabPlace, change: CodeEditorSelectionChange): void {
		const current = this.#places[this.#current];
		if (place.selection === null && current?.id === place.id) return;
		const replaces =
			current !== undefined && (!leaves(this.#last, place, change) || stands(current, place));
		this.#last = place;
		if (replaces) {
			this.#places = this.#places.map((each) => (each === current ? place : each));
			return;
		}
		const places = [...this.#places.slice(0, this.#current + 1), place];
		this.#places = places.slice(-MAXIMUM_PLACES);
		this.#current = this.#places.length - 1;
	}

	/** Notes where the person is without adding a place; null where no editor shows. */
	arrive(place: FileTabPlace | null): void {
		this.#last = place;
	}

	/** Whether a place comes before the current one, or after it. */
	has(step: -1 | 1): boolean {
		return this.#places[this.#current + step] !== undefined;
	}

	/** Makes the place before the current one, or after it, the current one. */
	go(step: -1 | 1): FileTabPlace | null {
		const place = this.#places[this.#current + step];
		if (place === undefined) return null;
		this.#current += step;
		return place;
	}

	/** The latest place; null for none. */
	latest(): FileTabPlace | null {
		return this.#places.at(-1) ?? null;
	}

	/** Drops places, with those the drop leaves beside one that stands for them. */
	remove(removed: (place: FileTabPlace) => boolean): void {
		const kept = this.#places.filter((place) => !removed(place));
		if (kept.length === this.#places.length) return;
		const places: FileTabPlace[] = [];
		for (const place of kept) {
			const previous = places.at(-1);
			if (previous === undefined || !stands(place, previous)) places.push(place);
		}
		this.#places = places;
		this.#current = places.length - 1;
	}

	/** Puts another place in each one's stead. */
	replace(replaced: (place: FileTabPlace) => FileTabPlace): void {
		this.#places = this.#places.map(replaced);
		this.#last = this.#last === null ? null : replaced(this.#last);
	}
}
