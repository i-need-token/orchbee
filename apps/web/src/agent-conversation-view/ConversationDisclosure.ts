import type { ConversationDisclosureView } from '../agent-conversation-policy';

const NO_PARTS: ReadonlySet<string> = new Set();

/**
 * What a person opened and folded in one conversation: rows, and parts inside rows such as a long
 * output shown in full. It outlives the rows, which come and go as they scroll, so what someone
 * opened stays open when it scrolls back into sight. Each change names its scope, the turn it is in,
 * so only that turn's rows are built again.
 *
 * It also keeps open, while a person looks at them, rows that are open only by default and would
 * fold as the turn goes on, such as a group of steps once something follows it, or the process
 * once the turn ends: what someone is reading does not fold under them.
 *
 * Find opens what holds the place it shows for as long as it shows it: those rows and parts open
 * over what the person chose, and fold back as they were once find moves on, unless the person
 * opened or folded one of them meanwhile.
 */
export class ConversationDisclosure implements ConversationDisclosureView {
	readonly #open = new Map<string, boolean>();
	readonly #parts = new Map<string, ReadonlySet<string>>();
	/** The rows kept open while in sight, by the scope each is in. */
	readonly #held = new Map<string, string>();
	/** The rows find opened for the place it shows, by the scope each is in. */
	#shown = new Map<string, string>();
	/** The parts find opened for the place it shows, by row, with the row's scope. */
	#shownParts = new Map<string, { readonly scope: string; readonly parts: ReadonlySet<string> }>();
	readonly #versions = new Map<string, number>();
	readonly #listeners = new Set<() => void>();
	#changes = 0;

	readonly isOpen = (key: string, fallback: boolean): boolean =>
		this.#shown.has(key) || (this.#open.get(key) ?? (this.#held.has(key) || fallback));

	readonly parts = (key: string): ReadonlySet<string> => {
		const own = this.#parts.get(key) ?? NO_PARTS;
		const shown = this.#shownParts.get(key);
		return shown === undefined ? own : new Set([...own, ...shown.parts]);
	};

	/**
	 * Another disclosure that starts as this one stands, for another view of the same conversation,
	 * which then goes its own way.
	 */
	copy(): ConversationDisclosure {
		const copy = new ConversationDisclosure();
		for (const [key, open] of this.#open) copy.#open.set(key, open);
		for (const [key, parts] of this.#parts) copy.#parts.set(key, parts);
		for (const [key, scope] of this.#held) copy.#held.set(key, scope);
		copy.#shown = new Map(this.#shown);
		copy.#shownParts = new Map(this.#shownParts);
		return copy;
	}

	/** Counts the changes in a scope, so that what was built from it knows when it is out of date. */
	version(scope: string): number {
		return this.#versions.get(scope) ?? 0;
	}

	/** Counts every change, which a view subscribes to. */
	readonly changes = (): number => this.#changes;

	set(scope: string, key: string, open: boolean): void {
		this.#open.set(key, open);
		this.#held.delete(key);
		this.#shown.delete(key);
		this.#changed(scope);
	}

	/**
	 * Opens the rows and parts that hold the place find shows, in place of those it opened for the
	 * place before, which fold back as they were. `keep` leaves what is open for the place open for
	 * good, as find does once it closes on it.
	 */
	showForFind(
		rows: ReadonlyMap<string, string>,
		parts: ReadonlyMap<string, { readonly scope: string; readonly parts: ReadonlySet<string> }>,
		keep = false,
	): void {
		const scopes = new Set<string>();
		if (keep) {
			for (const [key, scope] of this.#shown) {
				this.#open.set(key, true);
				scopes.add(scope);
			}
			for (const [key, shown] of this.#shownParts) {
				this.#parts.set(key, new Set([...(this.#parts.get(key) ?? NO_PARTS), ...shown.parts]));
				scopes.add(shown.scope);
			}
		}
		for (const scope of this.#shown.values()) scopes.add(scope);
		for (const shown of this.#shownParts.values()) scopes.add(shown.scope);
		for (const scope of rows.values()) scopes.add(scope);
		for (const shown of parts.values()) scopes.add(shown.scope);
		this.#shown = new Map(rows);
		this.#shownParts = new Map(parts);
		if (scopes.size === 0) return;
		this.#changes += 1;
		for (const scope of scopes) this.#versions.set(scope, this.version(scope) + 1);
		for (const listener of this.#listeners) listener();
	}

	/**
	 * Keeps an open row open through the changes that would fold it by default, until it is let go.
	 * It changes nothing that shows, so nothing is built again; a row the person opened or folded
	 * keeps what they chose.
	 */
	hold(scope: string, key: string): void {
		if (!this.#open.has(key)) this.#held.set(key, scope);
	}

	/** Lets go of the rows held open but those in `kept`; the rows let go of fold where they would. */
	release(kept: ReadonlySet<string>): void {
		const scopes = new Set<string>();
		for (const [key, scope] of this.#held) {
			if (kept.has(key)) continue;
			this.#held.delete(key);
			scopes.add(scope);
		}
		if (scopes.size === 0) return;
		this.#changes += 1;
		for (const scope of scopes) this.#versions.set(scope, this.version(scope) + 1);
		for (const listener of this.#listeners) listener();
	}

	setPart(scope: string, key: string, part: string, open: boolean): void {
		const parts = new Set(this.parts(key));
		if (open) parts.add(part);
		else parts.delete(part);
		this.#parts.set(key, parts);
		this.#shownParts.delete(key);
		this.#changed(scope);
	}

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	#changed(scope: string): void {
		this.#changes += 1;
		this.#versions.set(scope, this.version(scope) + 1);
		for (const listener of this.#listeners) listener();
	}
}
