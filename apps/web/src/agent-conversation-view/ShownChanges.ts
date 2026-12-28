/** Where in what a turn changed the pane is: at one of its files, from one of its changes on. */
export interface ChangesPanePlace {
	/** The turn that made the changes. */
	readonly turn: string;
	/** The file, by the path the turn's list has it under; null for the first of the list. */
	readonly path: string | null;
	/** Which of the file's changes, in the order made; null for where the file starts. */
	readonly change: number | null;
	/** How far past where that starts the person went, in pixels. */
	readonly past: number;
}

/** A place asked for; each new serial goes there again, even to the same one. */
export interface AskedChanges extends ChangesPanePlace {
	/** 0 for the place another view left, which nobody asked for in this one. */
	readonly serial: number;
}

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

/** What a view shows of the changes, for a view that shows the conversation after it. */
export interface ChangesPlace {
	readonly card: ChangesCardPlace | null;
	readonly pane: ChangesPanePlace | null;
}

/**
 * Which changes a view shows. A press on a file of a turn's list, or on a step that changed some,
 * shows them in a card over the conversation, right by what was pressed; from there the person can go
 * on to the pane, which has all that the turn changed and takes the place of the card until it closes.
 * The pane tells which file it has come to as the person reads on, which marks that file in the list.
 */
export class ShownChanges {
	readonly #listeners = new Set<() => void>();
	#card: ShownChangesCard | null;
	/** How far the person scrolled what the card shows, which only a view after this one asks for. */
	#cardPast: number;
	#asked: AskedChanges | null;
	#inSight: string | null = null;
	/** How far past the start of the file in sight the person went; null while they are where they asked for. */
	#past: number | null = null;

	constructor(place: ChangesPlace | null) {
		const card = place?.card ?? null;
		const pane = place?.pane ?? null;
		this.#card = card === null ? null : { ...card, serial: 0 };
		this.#cardPast = card?.past ?? 0;
		this.#asked = pane === null ? null : { ...pane, serial: 0 };
	}

	/** The card that shows, or would once the pane closes; null for none. */
	readonly card = (): ShownChangesCard | null => this.#card;

	/** The place in the pane asked for last; null while the pane does not show. */
	readonly asked = (): AskedChanges | null => this.#asked;

	/** The card that shows at a row; null where none does. */
	cardAt(row: string): ShownChangesCard | null {
		return this.#asked === null && this.#card?.row === row ? this.#card : null;
	}

	/** Which file of a turn's list shows, by its path; null where none of them does. */
	fileOf(turn: string | null): string | null {
		if (this.#asked !== null) return this.#asked.turn === turn ? this.#inSight : null;
		return this.#card !== null && this.#card.turn === turn ? this.#card.path : null;
	}

	/** What shows, for a view that shows the conversation after this one; null for nothing. */
	place(): ChangesPlace | null {
		if (this.#card === null && this.#asked === null) return null;
		return { card: this.#cardPlace(), pane: this.#panePlace() };
	}

	showCard(place: Omit<ChangesCardPlace, 'past'>): void {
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

	closeCard(): void {
		if (this.#card === null) return;
		this.#card = null;
		this.#cardPast = 0;
		this.#tell();
	}

	showPane(place: Omit<ChangesPanePlace, 'past'>): void {
		this.#asked = { ...place, past: 0, serial: (this.#asked?.serial ?? 0) + 1 };
		this.#inSight = place.path;
		this.#past = null;
		this.#tell();
	}

	/**
	 * Takes which file the pane has come to, and how far `past` its start the person went there; null
	 * for the place asked for.
	 */
	see(path: string | null, past: number | null): void {
		if (this.#asked === null) return;
		this.#past = past;
		if (this.#inSight === path) return;
		this.#inSight = path;
		this.#tell();
	}

	closePane(): void {
		if (this.#asked === null) return;
		this.#asked = null;
		this.#inSight = null;
		this.#past = null;
		this.#tell();
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	#cardPlace(): ChangesCardPlace | null {
		if (this.#card === null) return null;
		const { fit, path, row, turn } = this.#card;
		return { fit, past: this.#cardPast, path, row, turn };
	}

	#panePlace(): ChangesPanePlace | null {
		if (this.#asked === null) return null;
		const { change, past, path, turn } = this.#asked;
		return this.#past === null
			? { change, past, path, turn }
			: { change: null, past: this.#past, path: this.#inSight, turn };
	}

	#tell(): void {
		for (const listener of this.#listeners) listener();
	}
}
