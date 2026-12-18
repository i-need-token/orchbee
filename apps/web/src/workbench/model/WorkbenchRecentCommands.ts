import type { LiveRecentCommands } from '../../agent-conversation-live';
import {
	readWorkbenchAgentRecentCommands,
	WORKBENCH_AGENT_RECENT_COMMANDS_LIMIT,
	writeWorkbenchAgentRecentCommands,
	type WorkbenchAgentRecentCommands,
	type WorkbenchLayoutStorage,
} from '../../workbench-layout-storage';
import type { WorkbenchConversationProvider } from '../types/workbench-agent-conversations';

const NONE: readonly string[] = [];

/**
 * The commands the person ran lately from the conversations of each Agent in this window, the latest
 * first, which every one of that Agent's conversations lists first after `/`. The device keeps them
 * by Agent, read once as the window opens and saved each time a command runs.
 */
export class WorkbenchRecentCommands {
	#agents: WorkbenchAgentRecentCommands;
	readonly #lists = new Map<WorkbenchConversationProvider, LiveRecentCommands>();
	readonly #listeners = new Set<() => void>();
	readonly #storage: WorkbenchLayoutStorage | undefined;

	constructor(storage: WorkbenchLayoutStorage | undefined) {
		this.#storage = storage;
		this.#agents = readWorkbenchAgentRecentCommands(storage);
	}

	/** The commands one Agent's conversations ran lately. */
	of(provider: WorkbenchConversationProvider): LiveRecentCommands {
		let list = this.#lists.get(provider);
		if (list === undefined) {
			list = {
				names: () => this.#agents[provider] ?? NONE,
				subscribe: (listener) => {
					this.#listeners.add(listener);
					return () => {
						this.#listeners.delete(listener);
					};
				},
				used: (name) => this.#used(provider, name),
			};
			this.#lists.set(provider, list);
		}
		return list;
	}

	#used(provider: WorkbenchConversationProvider, name: string): void {
		const names = this.#agents[provider] ?? NONE;
		if (names[0] === name) return;
		const next = [name, ...names.filter((one) => one !== name)].slice(
			0,
			WORKBENCH_AGENT_RECENT_COMMANDS_LIMIT,
		);
		this.#agents = { ...this.#agents, [provider]: next };
		writeWorkbenchAgentRecentCommands(this.#storage, this.#agents);
		for (const listener of this.#listeners) listener();
	}
}
