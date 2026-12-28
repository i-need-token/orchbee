import type { ConversationStatusLineLook } from '../../agent-conversation-view';
import {
	followWorkbenchAgentStatusLine,
	readWorkbenchAgentStatusLine,
	writeWorkbenchAgentStatusLine,
	type WorkbenchAgentStatusLine,
	type WorkbenchLayoutStorage,
} from '../../workbench-layout-storage';

/**
 * How the person has the status lines of their Agents shown, the same in every conversation. The
 * device keeps it, read once as the window opens, saved with each choice, and followed when another
 * window makes one.
 */
export class WorkbenchStatusLineLook implements ConversationStatusLineLook {
	readonly #listeners = new Set<() => void>();
	#shown: WorkbenchAgentStatusLine;
	readonly #storage: WorkbenchLayoutStorage | undefined;

	constructor(storage: WorkbenchLayoutStorage | undefined) {
		this.#storage = storage;
		this.#shown = readWorkbenchAgentStatusLine(storage);
	}

	readonly current = (): WorkbenchAgentStatusLine => this.#shown;

	/** Takes what the person chooses in another window, until the returned function is called. */
	readonly follow = (): (() => void) =>
		followWorkbenchAgentStatusLine(this.#storage, (shown) => this.#take(shown));

	readonly show = (shown: WorkbenchAgentStatusLine): void => {
		this.#take(shown);
		writeWorkbenchAgentStatusLine(this.#storage, shown);
	};

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	#take(shown: WorkbenchAgentStatusLine): void {
		this.#shown = shown;
		for (const listener of this.#listeners) listener();
	}
}
