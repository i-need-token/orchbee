import {
	readWorkbenchAgentPanels,
	writeWorkbenchAgentPanel,
	type WorkbenchAgentPanelRecord,
	type WorkbenchAgentPanelView,
	type WorkbenchLayoutStorage,
} from '../../workbench-layout-storage';
import type { WorkbenchConversationProvider } from '../types/workbench-agent-conversations';

/**
 * What this device keeps of the Panels of the window's Session that show Agents, for a window to show
 * each as it was from its first frame on: after it loads anew, the app updated or the computer
 * restarted. In a Session the Client cannot name they last as long as the window.
 */
export class WorkbenchAgentPanelRecords {
	readonly #panels: Map<string, WorkbenchAgentPanelRecord>;
	readonly #session: string | null;
	readonly #storage: WorkbenchLayoutStorage | undefined;

	/** `session` is the window's Session, by its name in lower case; null where the Client has none. */
	constructor(storage: WorkbenchLayoutStorage | undefined, session: string | null) {
		this.#panels = new Map(session === null ? [] : readWorkbenchAgentPanels(storage, session));
		this.#session = session;
		this.#storage = storage;
	}

	/** Each Panel's record, by its main Presentation. */
	get panels(): ReadonlyMap<string, WorkbenchAgentPanelRecord> {
		return this.#panels;
	}

	/** Keeps what a Panel shows of the Agent there, with the conversation that one was in last. */
	keepView(
		presentationId: string,
		agent: WorkbenchConversationProvider,
		view: WorkbenchAgentPanelView,
	): void {
		const kept = this.#panels.get(presentationId);
		const conversationId = kept?.agent === agent ? kept.conversationId : null;
		this.#keep(presentationId, { agent, conversationId, view });
	}

	/** Keeps the conversation a Panel shows of the Agent there; null once there is none to go back to. */
	keepConversation(
		presentationId: string,
		agent: WorkbenchConversationProvider,
		conversationId: string | null,
	): void {
		const view = this.#panels.get(presentationId)?.view ?? 'conversation';
		this.#keep(presentationId, { agent, conversationId, view });
	}

	forget(presentationId: string): void {
		if (!this.#panels.delete(presentationId) || this.#session === null) return;
		writeWorkbenchAgentPanel(this.#storage, this.#session, presentationId, null);
	}

	#keep(presentationId: string, panel: WorkbenchAgentPanelRecord): void {
		const kept = this.#panels.get(presentationId);
		if (
			kept !== undefined &&
			kept.agent === panel.agent &&
			kept.conversationId === panel.conversationId &&
			kept.view === panel.view
		) {
			return;
		}
		this.#panels.set(presentationId, panel);
		if (this.#session === null) return;
		writeWorkbenchAgentPanel(this.#storage, this.#session, presentationId, panel);
	}
}
