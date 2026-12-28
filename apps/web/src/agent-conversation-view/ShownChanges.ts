/** How a card of changes stands at the row it was opened from. */
export interface ChangesCardFit {
	/** Whether it ends at its edge, above what was pressed, or starts there, below it. */
	readonly side: 'above' | 'below';
	/** How far below the top of the row that edge is, in CSS pixels; negative for above the row. */
	readonly edge: number;
	/** How tall it may be, in CSS pixels. */
	readonly room: number;
}

/** What a card of changes shows, and at which row of the conversation. */
export interface ChangesCardPlace {
	/** The turn that made the changes. */
	readonly turn: string;
	/** The row it was opened from: the turn's list of files, or a step. */
	readonly row: string;
	/** Which file of that list it shows, by its path; null for all that the step changed. */
	readonly path: string | null;
	readonly fit: ChangesCardFit;
	/** How far the person scrolled what it shows, in CSS pixels. */
	readonly past: number;
}

/** A card as a view shows it; each new serial shows another file, or the same from its start again. */
export interface ShownChangesCard extends ChangesCardPlace {
	/** 0 for the card another view left open, which nobody asked for in this one. */
	readonly serial: number;
}

/** Where in what a turn changed a person goes: to one of its files, from one of its changes on. */
export interface AskedChanges {
	/** The file, by the path the turn's list has it under; null for the first of the list. */
	readonly path: string | null;
	/** Which of the file's changes, in the order made; null for where the file starts. */
	readonly change: number | null;
}

/** The window of all that a turn changed, as the person opened it. */
export interface ChangesWindowPlace extends AskedChanges {
	/** The turn that made the changes. */
	readonly turn: string;
	/** The row it was opened from. */
	readonly row: string;
	/** Where across the page the conversation has its middle, in percent of the page's width. */
	readonly middle: number;
}

/**
 * Which changes a view shows. A press on a file of a turn's list, or on a step that changed some,
 * shows them in a card over the conversation, right by what was pressed; from there the person can go
 * on to a window with all that the turn changed, which takes the place of the card. That window is for
 * one look: it closes to the conversation as it was, and no view after this one opens it again.
 */
export class ShownChanges {
	readonly #listeners = new Set<() => void>();
	#card: ShownChangesCard | null;
	/** How far the person scrolled what the card shows, which only a view after this one asks for. */
	#cardPast: number;
	#window: ChangesWindowPlace | null = null;

	constructor(card: ChangesCardPlace | null) {
		this.#card = card === null ? null : { ...card, serial: 0 };
		this.#cardPast = card?.past ?? 0;
	}

	/** The card that shows; null for none. */
	readonly card = (): ShownChangesCard | null => this.#card;

	/** The window that shows; null for none. */
	readonly window = (): ChangesWindowPlace | null => this.#window;

	/** The card that shows at a row; null where none does. */
	cardAt(row: string): ShownChangesCard | null {
		return this.#card?.row === row ? this.#card : null;
	}

	/** Which file of a turn's list the card shows, by its path; null where it shows none of them. */
	fileOf(turn: string | null): string | null {
		return this.#card !== null && this.#card.turn === turn ? this.#card.path : null;
	}

	/** The card, for a view that shows the conversation after this one; null for none. */
	place(): ChangesCardPlace | null {
		if (this.#card === null) return null;
		const { fit, path, row, turn } = this.#card;
		return { fit, past: this.#cardPast, path, row, turn };
	}

	showCard(place: Omit<ChangesCardPlace, 'past'>): void {
		this.#window = null;
		this.#card = { ...place, past: 0, serial: (this.#card?.serial ?? 0) + 1 };
		this.#cardPast = 0;
		this.#tell();
	}

	/** Has the card stand as it fits now. */
	fitCard(fit: ChangesCardFit): void {
		const card = this.#card;
		if (card === null) return;
		const { edge, room, side } = card.fit;
		if (side === fit.side && edge === fit.edge && room === fit.room) return;
		this.#card = { ...card, fit };
		this.#tell();
	}

	/** Takes how far the person scrolled what the card shows. */
	readCard(past: number): void {
		this.#cardPast = past;
	}

	showWindow(place: ChangesWindowPlace): void {
		this.#card = null;
		this.#cardPast = 0;
		this.#window = place;
		this.#tell();
	}

	/** Puts away the card or the window. */
	close(): void {
		if (this.#card === null && this.#window === null) return;
		this.#card = null;
		this.#cardPast = 0;
		this.#window = null;
		this.#tell();
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	#tell(): void {
		for (const listener of this.#listeners) listener();
	}
}
