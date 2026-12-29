import {
	readWorkbenchAgentPanelView,
	writeWorkbenchAgentPanelView,
	type WorkbenchAgentPanelView,
	type WorkbenchLayoutStorage,
} from '../../workbench-layout-storage';
import type {
	WorkbenchConversationAgent,
	WorkbenchConversationProvider,
} from '../types/workbench-agent-conversations';
import { WorkbenchAgentPanelRecords } from './WorkbenchAgentPanelRecords';

/** What says whether the conversation of an Agent that is gone goes on showing in its Panel. */
export interface OutlivingConversations {
	/** Whether the person had the Agent exit that is gone from this main Presentation. */
	exitAsked(presentationId: string): boolean;
	/** Whether the conversation of an Agent of this provider can go on showing without it. */
	outlives(provider: WorkbenchConversationProvider): boolean;
	/** Hears that the Agent is gone from this main Presentation, and its conversation with it. */
	over(presentationId: string): void;
}

/** Hears that a person switched the Panel whose main Presentation this is to `view`. */
type PanelSwitchListener = (presentationId: string, view: WorkbenchAgentPanelView) => void;

/**
 * What each Panel running an Agent shows, its conversation or its terminal, by the Panel's main
 * Presentation. A Panel shows first what the person last switched one to on this device, else the
 * conversation, and where nothing reads the conversation, as on another machine, the terminal; from
 * then on it keeps its own until switched, also in a window that opens anew, so switching one never
 * changes another already shown. A Panel whose Agent exited by itself goes on showing the
 * conversation it showed, where that outlives its Agent; once the person had the Agent exit, it shows
 * the terminal.
 */
export class WorkbenchAgentPanelViews {
	/** The Agents that run now, by their Panels. */
	#agents: ReadonlyMap<string, WorkbenchConversationAgent> = new Map();
	/** The device's choice as a person last made it; null before anyone has made one. */
	#chosen: WorkbenchAgentPanelView | null;
	readonly #elsewhere: (presentationId: string) => boolean;
	/**
	 * The Panels whose Agents exited while they showed the conversation, which they can go on showing,
	 * and those another window showed an Agent in, which may run or come back there.
	 */
	readonly #left = new Set<string>();
	readonly #listeners = new Set<() => void>();
	/** The Agents whose conversations outlive them, as they count once they exited, by their Panels. */
	readonly #outlived = new Map<string, WorkbenchConversationAgent>();
	/** What this device keeps of the Panels for the windows after this one. */
	readonly records: WorkbenchAgentPanelRecords;
	/**
	 * The title the Session sent last for each Panel's Agent, with the conversation that one was in as
	 * the title came.
	 */
	readonly #sentTitles = new Map<
		string,
		{ readonly conversationId: string; readonly title: string }
	>();
	/** The Agents that are starting, whose Panels keep what they show until the Agents run. */
	readonly #starting = new Map<string, WorkbenchConversationAgent>();
	readonly #storage: WorkbenchLayoutStorage | undefined;
	readonly #switched = new Set<PanelSwitchListener>();
	/** The titles this window read of the conversations the Panels show, or showed last. */
	readonly #titles = new Map<string, string>();
	/** The titles of earlier conversations that open in new Tabs, by ID, until those Tabs show. */
	readonly #titlesOfOpening = new Map<string, string>();
	/** The Panels another window showed an Agent in that this one has not seen run there yet. */
	readonly #unseen = new Set<string>();
	#version = 0;
	readonly #views = new Map<string, WorkbenchAgentPanelView>();

	/**
	 * `session` is the window's Session, by its name in lower case; null where the Client has none.
	 * `elsewhere` tells whether a Presentation's terminal runs on another machine.
	 */
	constructor(
		storage: WorkbenchLayoutStorage | undefined,
		session: string | null,
		elsewhere: (presentationId: string) => boolean,
	) {
		this.#chosen = readWorkbenchAgentPanelView(storage);
		this.#elsewhere = elsewhere;
		this.#storage = storage;
		this.records = new WorkbenchAgentPanelRecords(storage, session);
		for (const [presentationId, { agent, view }] of this.records.panels) {
			this.#left.add(presentationId);
			this.#outlived.set(presentationId, { provider: agent, state: 'ended' });
			this.#unseen.add(presentationId);
			this.#views.set(presentationId, view);
		}
	}

	/** Changes with every switch, for a view that renders from `of`. */
	readonly getSnapshot = (): number => this.#version;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Hears each switch a person makes, before the Panel shows what they switched it to. */
	readonly subscribeSwitches = (listener: PanelSwitchListener): (() => void) => {
		this.#switched.add(listener);
		return () => {
			this.#switched.delete(listener);
		};
	};

	/** What a Panel this device has not shown yet shows first, for an Agent on this computer. */
	next(): WorkbenchAgentPanelView {
		return this.#chosen ?? 'conversation';
	}

	/** What that Panel shows, or would if it were shown now, which leaves its own open until it is. */
	peek(presentationId: string): WorkbenchAgentPanelView {
		return this.#views.get(presentationId) ?? this.#first(presentationId);
	}

	/** What the Panel whose main Presentation this is shows; the first answer stays its own. */
	of(presentationId: string): WorkbenchAgentPanelView {
		let view = this.#views.get(presentationId);
		if (view === undefined) {
			view = this.#first(presentationId);
			this.#views.set(presentationId, view);
		}
		return view;
	}

	/** A person switched a Panel, which the next Panels on this device show first too. */
	set(presentationId: string, view: WorkbenchAgentPanelView): void {
		if (this.#chosen !== view) {
			this.#chosen = view;
			writeWorkbenchAgentPanelView(this.#storage, view);
		}
		this.show(presentationId, view);
	}

	/**
	 * A person went to what only `view` can show of a Panel's Agent, which says nothing of what the
	 * next Panels on this device show first.
	 */
	show(presentationId: string, view: WorkbenchAgentPanelView): void {
		if (this.#views.get(presentationId) === view) return;
		this.#views.set(presentationId, view);
		this.#keepViews();
		for (const listener of this.#switched) listener(presentationId, view);
		this.#changed();
	}

	/**
	 * The title of the conversation the Panel shows, or showed last: the one the Session sent of it,
	 * which it keeps once its Agent exited and the Session sends none, else the one this window read;
	 * null for none.
	 */
	titleOf(presentationId: string): string | null {
		const sent = this.#sentTitles.get(presentationId);
		return sent !== undefined && sent.conversationId === this.#conversationOf(presentationId)
			? sent.title
			: (this.#titles.get(presentationId) ?? null);
	}

	/**
	 * Takes the title the Session sends of the conversation the Panel's Agent is in. The Session goes on
	 * sending the last one's for a moment after the Agent went to another, which that title never names.
	 */
	setSentTitle(presentationId: string, title: string): void {
		const conversationId = this.#conversationOf(presentationId);
		if (conversationId === null || this.#sentTitles.get(presentationId)?.title === title) return;
		this.#sentTitles.set(presentationId, { conversationId, title });
		this.#changed();
	}

	/** An earlier conversation of this title opens in a new Tab, which goes by it from the start. */
	opensInTab(conversationId: string, title: string | null): void {
		if (title !== null) this.#titlesOfOpening.set(conversationId, title);
	}

	/** Takes the title of the conversation the Panel shows as its view reads it; null for one without. */
	setTitle(presentationId: string, title: string | null): void {
		if ((this.#titles.get(presentationId) ?? null) === title) return;
		if (title === null) this.#titles.delete(presentationId);
		else this.#titles.set(presentationId, title);
		this.#changed();
	}

	/**
	 * The Agent that exited in the Panel's main terminal while the Panel showed its conversation, which
	 * it can go on showing, or that another window showed there until this one sees it; undefined for
	 * none. Only a Panel where no Agent runs has one.
	 */
	leftOf(presentationId: string): WorkbenchConversationAgent | undefined {
		return this.#left.has(presentationId) || this.#views.get(presentationId) === 'conversation'
			? this.#outlived.get(presentationId)
			: undefined;
	}

	/**
	 * The Agent that started from its conversation's page exited again before anything reported it to
	 * run, and the Panel goes on showing its conversation, as that of any that exited by itself.
	 */
	exitedAtStart(presentationId: string): void {
		const agent = this.#starting.get(presentationId);
		if (agent === undefined) return;
		this.#starting.delete(presentationId);
		this.#left.add(presentationId);
		this.#outlived.set(presentationId, { provider: agent.provider, state: 'ended' });
		this.#changed();
	}

	/**
	 * The person goes on from the conversation of an Agent that exited to its terminal, which is all the
	 * Panel shows from then on, as once they had the Agent exit.
	 */
	leaveConversation(presentationId: string): void {
		if (this.#agents.has(presentationId)) {
			this.show(presentationId, 'terminal');
			return;
		}
		this.#left.delete(presentationId);
		this.#outlived.delete(presentationId);
		this.#drop(presentationId);
		this.#changed();
	}

	/** The Panels that show the conversation of an Agent that exited there, by that Agent. */
	left(running: ReadonlyMap<string, unknown>): ReadonlyMap<string, WorkbenchConversationAgent> {
		return new Map(
			[...this.#outlived].filter(
				([presentationId]) =>
					!running.has(presentationId) && this.#views.get(presentationId) === 'conversation',
			),
		);
	}

	/** The Panels whose Agents start from their conversations' pages, until the Agents run. */
	starting(running: ReadonlyMap<string, unknown>): ReadonlyMap<string, WorkbenchConversationAgent> {
		return new Map([...this.#starting].filter(([presentationId]) => !running.has(presentationId)));
	}

	/**
	 * A Panel whose Agent, one of `provider`, starts from its conversation's page shows its conversation
	 * once the Agent runs, without changing what the next Panels on this device show first.
	 * `conversationId` names the earlier conversation the Agent goes to; null for a new one.
	 */
	starts(
		presentationId: string,
		provider: WorkbenchConversationProvider,
		conversationId: string | null,
	): void {
		this.#starting.set(presentationId, { provider, state: 'working' });
		this.#views.set(presentationId, 'conversation');
		this.records.keepView(presentationId, provider, 'conversation');
		if (conversationId === null) return;
		const title = this.#titlesOfOpening.get(conversationId);
		if (title === undefined) return;
		this.#titlesOfOpening.delete(conversationId);
		this.setTitle(presentationId, title);
	}

	/**
	 * Takes which Agents run now, `complete` once every terminal was looked at. A Panel that showed the
	 * conversation of one that exited by itself keeps what it shows, where that is one of
	 * `conversations` that outlives its Agent and the Panel still `stands`. Any other whose Agent left
	 * shows its terminal, and an Agent that starts there again shows first as this device's next one
	 * does, or as another window showed it there where this one never saw it run. A Panel whose Agent is
	 * starting keeps its own until it runs.
	 */
	retain(
		running: ReadonlyMap<string, WorkbenchConversationAgent>,
		complete: boolean,
		conversations: OutlivingConversations | undefined,
		stands: (presentationId: string) => boolean,
	): void {
		const before = this.#agents;
		this.#agents = running;
		const outlives = (provider: WorkbenchConversationProvider): boolean =>
			conversations?.outlives(provider) === true;
		const waits = (presentationId: string): boolean =>
			this.#unseen.has(presentationId) && (!complete || stands(presentationId));
		let fell = false;
		for (const [presentationId, { provider }] of running) {
			this.#left.delete(presentationId);
			this.#starting.delete(presentationId);
			this.#unseen.delete(presentationId);
			if (!outlives(provider)) this.#outlived.delete(presentationId);
			else if (this.#outlived.get(presentationId)?.provider !== provider) {
				this.#outlived.set(presentationId, { provider, state: 'ended' });
			}
		}
		for (const [presentationId, { provider }] of this.#outlived) {
			if (running.has(presentationId)) continue;
			if (this.#unseen.has(presentationId) && !complete) continue;
			const shows = this.leftOf(presentationId) !== undefined;
			const asked = conversations?.exitAsked(presentationId) === true;
			if (shows && !asked && outlives(provider) && stands(presentationId)) {
				this.#left.add(presentationId);
			} else {
				this.#left.delete(presentationId);
				this.#outlived.delete(presentationId);
				fell ||= shows;
			}
		}
		const kept = (presentationId: string): boolean =>
			running.has(presentationId) ||
			this.#starting.has(presentationId) ||
			this.#left.has(presentationId) ||
			waits(presentationId);
		const known = [this.#views, this.#sentTitles, this.#titles].flatMap((of) => [...of.keys()]);
		for (const presentationId of new Set(known)) {
			if (!kept(presentationId)) this.#drop(presentationId);
		}
		this.#keepViews();
		for (const presentationId of before.keys()) {
			if (!kept(presentationId)) conversations?.over(presentationId);
		}
		// Such a Panel was taken to go on showing its conversation until now.
		if (fell) this.#changed();
	}

	toggle(presentationId: string): void {
		this.set(
			presentationId,
			this.of(presentationId) === 'conversation' ? 'terminal' : 'conversation',
		);
	}

	/** The conversation the Panel's Agent is in, or was in last; null before one is known. */
	#conversationOf(presentationId: string): string | null {
		return this.records.panels.get(presentationId)?.conversationId ?? null;
	}

	/** Lets go of what the Panel showed of its Agent, for the next one there to start anew. */
	#drop(presentationId: string): void {
		this.#sentTitles.delete(presentationId);
		this.#titles.delete(presentationId);
		this.#unseen.delete(presentationId);
		if (this.#views.delete(presentationId)) this.records.forget(presentationId);
	}

	#first(presentationId: string): WorkbenchAgentPanelView {
		return this.#elsewhere(presentationId) ? 'terminal' : this.next();
	}

	/** Keeps what each Panel shows of the Agent that runs there, or left its conversation there. */
	#keepViews(): void {
		for (const [presentationId, view] of this.#views) {
			const agent = this.#agents.get(presentationId) ?? this.leftOf(presentationId);
			if (agent !== undefined) this.records.keepView(presentationId, agent.provider, view);
		}
	}

	#changed(): void {
		this.#version += 1;
		for (const listener of this.#listeners) listener();
	}
}
