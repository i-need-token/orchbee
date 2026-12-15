import type { ConversationDisclosureView } from './conversation-display-policy';

const NO_PARTS: ReadonlySet<string> = new Set();

/**
 * What a person opened and folded in one conversation: rows, and parts inside rows such as a long
 * output shown in full. It outlives the rows, which come and go as they scroll, so what someone
 * opened stays open when it scrolls back into sight. Each change names its scope, the turn it is in,
 * so only that turn's rows are built again.
 */
export class ConversationDisclosure implements ConversationDisclosureView {
	readonly #open = new Map<string, boolean>();
	readonly #parts = new Map<string, ReadonlySet<string>>();
	readonly #versions = new Map<string, number>();
	readonly #listeners = new Set<() => void>();
	#changes = 0;

	readonly isOpen = (key: string, fallback: boolean): boolean => this.#open.get(key) ?? fallback;

	readonly parts = (key: string): ReadonlySet<string> => this.#parts.get(key) ?? NO_PARTS;

	/** Counts the changes in a scope, so that what was built from it knows when it is out of date. */
	version(scope: string): number {
		return this.#versions.get(scope) ?? 0;
	}

	/** Counts every change, which a view subscribes to. */
	readonly changes = (): number => this.#changes;

	set(scope: string, key: string, open: boolean): void {
		this.#open.set(key, open);
		this.#changed(scope);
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
