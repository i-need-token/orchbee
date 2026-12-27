/** Where in what a turn changed the person looks: one of its files, from one of its changes on. */
export interface ChangesPlace {
	/** The turn that made the changes. */
	readonly turn: string;
	/** The file, by the path the turn's list has it under; null for the first of the list. */
	readonly path: string | null;
	/** Which of the file's changes, in the order made; null for where the file starts. */
	readonly change: number | null;
}

/** A place asked for; each new serial goes there again, even to the same one. */
export interface AskedChanges extends ChangesPlace {
	readonly serial: number;
}

/**
 * Which turn's changed files a view shows beside its conversation, or over it, and which of them is
 * in sight. The person asks for a place from the turn's list or from a step; the pane that shows them
 * tells which file it has come to as they read on, which marks that file's line in the list.
 */
export class ShownChanges {
	readonly #listeners = new Set<() => void>();
	#asked: AskedChanges | null;
	#inSight: string | null = null;

	constructor(place: ChangesPlace | null) {
		this.#asked = place === null ? null : { ...place, serial: 0 };
	}

	/** The place asked for last; null while no changes show. */
	readonly asked = (): AskedChanges | null => this.#asked;

	/** The file in sight, where it is one of the turn's; null while none of them shows. */
	fileOf(turn: string | null): string | null {
		return this.#asked !== null && this.#asked.turn === turn ? this.#inSight : null;
	}

	/** Where the person looks, for a view that shows the conversation after this one. */
	place(): ChangesPlace | null {
		if (this.#asked === null) return null;
		const { change, path, turn } = this.#asked;
		const moved = this.#inSight !== null && this.#inSight !== path;
		return moved ? { change: null, path: this.#inSight, turn } : { change, path, turn };
	}

	show(place: ChangesPlace): void {
		this.#asked = { ...place, serial: (this.#asked?.serial ?? 0) + 1 };
		this.#inSight = place.path;
		this.#tell();
	}

	/** Takes which file the pane that shows them has come to. */
	see(path: string | null): void {
		if (this.#asked === null || this.#inSight === path) return;
		this.#inSight = path;
		this.#tell();
	}

	close(): void {
		if (this.#asked === null) return;
		this.#asked = null;
		this.#inSight = null;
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
