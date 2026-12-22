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

/** Hears that a person switched the Panel whose main Presentation this is to `view`. */
type PanelSwitchListener = (presentationId: string, view: WorkbenchAgentPanelView) => void;

/**
 * What each Panel running an Agent shows, its conversation or its terminal, by the Panel's main
 * Presentation, as this window keeps it. A Panel shows first what the person last switched one to on
 * this device, else its terminal on a desktop layout and its conversation on a phone's; from then on
 * it keeps its own until switched, so switching one never changes another already shown. A Panel
 * whose Agent exited goes on showing the conversation it showed, where that outlives its Agent.
 */
export class WorkbenchAgentPanelViews {
	/** The device's choice as a person last made it; null before anyone has made one. */
	#chosen: WorkbenchAgentPanelView | null;
	/** The Panels whose Agents exited while they showed the conversation, which they can go on showing. */
	readonly #left = new Set<string>();
	readonly #listeners = new Set<() => void>();
	readonly #mobile: () => boolean;
	/** The Agents whose conversations outlive them, as they count once they exited, by their Panels. */
	readonly #outlived = new Map<string, WorkbenchConversationAgent>();
	/** The Panels whose Agents are starting, which keep what they show until their Agents run. */
	readonly #starting = new Set<string>();
	readonly #storage: WorkbenchLayoutStorage | undefined;
	readonly #switched = new Set<PanelSwitchListener>();
	/** The titles this window read of the conversations the Panels show, or showed last. */
	readonly #titles = new Map<string, string>();
	#version = 0;
	readonly #views = new Map<string, WorkbenchAgentPanelView>();

	constructor(storage: WorkbenchLayoutStorage | undefined, mobile: () => boolean) {
		this.#chosen = readWorkbenchAgentPanelView(storage);
		this.#mobile = mobile;
		this.#storage = storage;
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

	/** What a Panel this device has not shown yet shows first. */
	next(): WorkbenchAgentPanelView {
		return this.#chosen ?? (this.#mobile() ? 'conversation' : 'terminal');
	}

	/** What that Panel shows, or would if it were shown now, which leaves its own open until it is. */
	peek(presentationId: string): WorkbenchAgentPanelView {
		return this.#views.get(presentationId) ?? this.next();
	}

	/** What the Panel whose main Presentation this is shows; the first answer stays its own. */
	of(presentationId: string): WorkbenchAgentPanelView {
		let view = this.#views.get(presentationId);
		if (view === undefined) {
			view = this.next();
			this.#views.set(presentationId, view);
		}
		return view;
	}

	/** A person switched a Panel, which the next Panels on this device show first too. */
	set(presentationId: string, view: WorkbenchAgentPanelView): void {
		const changed = this.#views.get(presentationId) !== view;
		this.#views.set(presentationId, view);
		if (this.#chosen !== view) {
			this.#chosen = view;
			writeWorkbenchAgentPanelView(this.#storage, view);
		}
		if (!changed) return;
		for (const listener of this.#switched) listener(presentationId, view);
		this.#changed();
	}

	/** The title this window read of the conversation the Panel shows, or showed last; null for none. */
	titleOf(presentationId: string): string | null {
		return this.#titles.get(presentationId) ?? null;
	}

	/** Takes the title of the conversation the Panel shows as its view reads it; null for one without. */
	setTitle(presentationId: string, title: string | null): void {
		if (this.titleOf(presentationId) === title) return;
		if (title === null) this.#titles.delete(presentationId);
		else this.#titles.set(presentationId, title);
		this.#changed();
	}

	/**
	 * The Agent that exited in the Panel's main terminal while the Panel showed its conversation, which
	 * it can go on showing; undefined for none. Only a Panel where no Agent runs has one.
	 */
	leftOf(presentationId: string): WorkbenchConversationAgent | undefined {
		return this.#left.has(presentationId) || this.#views.get(presentationId) === 'conversation'
			? this.#outlived.get(presentationId)
			: undefined;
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

	/**
	 * A Panel whose Agent starts from its conversation's page shows its conversation once the Agent
	 * runs, without changing what the next Panels on this device show first.
	 */
	starts(presentationId: string): void {
		this.#starting.add(presentationId);
		this.#views.set(presentationId, 'conversation');
	}

	/**
	 * Takes which Agents run now, quietly. A Panel that showed the conversation of one that exited
	 * keeps what it shows, where that conversation `outlives` its Agent and the Panel still `stands`.
	 * Any other whose Agent left shows its terminal, and an Agent that starts there again shows first
	 * as this device's next one does. A Panel whose Agent is starting keeps its own until it runs.
	 */
	retain(
		running: ReadonlyMap<string, WorkbenchConversationAgent>,
		outlives: (provider: WorkbenchConversationProvider) => boolean,
		stands: (presentationId: string) => boolean,
	): void {
		for (const [presentationId, { provider }] of running) {
			this.#left.delete(presentationId);
			this.#starting.delete(presentationId);
			if (!outlives(provider)) this.#outlived.delete(presentationId);
			else if (this.#outlived.get(presentationId)?.provider !== provider) {
				this.#outlived.set(presentationId, { provider, state: 'ended' });
			}
		}
		for (const presentationId of this.#outlived.keys()) {
			if (running.has(presentationId)) continue;
			if (this.leftOf(presentationId) !== undefined && stands(presentationId)) {
				this.#left.add(presentationId);
			} else {
				this.#left.delete(presentationId);
				this.#outlived.delete(presentationId);
			}
		}
		const kept = (presentationId: string): boolean =>
			running.has(presentationId) ||
			this.#starting.has(presentationId) ||
			this.#left.has(presentationId);
		for (const presentationId of this.#views.keys()) {
			if (!kept(presentationId)) this.#views.delete(presentationId);
		}
		for (const presentationId of this.#titles.keys()) {
			if (!kept(presentationId)) this.#titles.delete(presentationId);
		}
	}

	toggle(presentationId: string): void {
		this.set(
			presentationId,
			this.of(presentationId) === 'conversation' ? 'terminal' : 'conversation',
		);
	}

	#changed(): void {
		this.#version += 1;
		for (const listener of this.#listeners) listener();
	}
}
