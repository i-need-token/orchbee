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
 */
export class ConversationDisclosure implements ConversationDisclosureView {
	readonly #open = new Map<string, boolean>();
	readonly #parts = new Map<string, ReadonlySet<string>>();
	/** The rows kept open while in sight, by the scope each is in. */
	readonly #held = new Map<string, string>();
	readonly #versions = new Map<string, number>();
	readonly #listeners = new Set<() => void>();
	#changes = 0;

	readonly isOpen = (key: string, fallback: boolean): boolean =>
		this.#open.get(key) ?? (this.#held.has(key) || fallback);

	readonly parts = (key: string): ReadonlySet<string> => this.#parts.get(key) ?? NO_PARTS;

	/** Counts the changes in a scope, so that what was built from it knows when it is out of date. */
	version(scope: string): number {
		return this.#versions.get(scope) ?? 0;
	}

	/** Counts every change, which a view subscribes to. */
	readonly changes = (): number => this.#changes;

	set(scope: string, key: string, open: boolean): void {
		this.#open.set(key, open);
		this.#held.delete(key);
		this.#changed(scope);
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
