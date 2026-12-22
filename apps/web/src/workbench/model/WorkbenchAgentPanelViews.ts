import {
	readWorkbenchAgentPanelView,
	writeWorkbenchAgentPanelView,
	type WorkbenchAgentPanelView,
	type WorkbenchLayoutStorage,
} from '../../workbench-layout-storage';

/** Hears that a person switched the Panel whose main Presentation this is to `view`. */
type PanelSwitchListener = (presentationId: string, view: WorkbenchAgentPanelView) => void;

/**
 * What each Panel running an Agent shows, its conversation or its terminal, by the Panel's main
 * Presentation, as this window keeps it. A Panel shows first what the person last switched one to on
 * this device, else its terminal on a desktop layout and its conversation on a phone's; from then on
 * it keeps its own until switched, so switching one never changes another already shown.
 */
export class WorkbenchAgentPanelViews {
	/** The device's choice as a person last made it; null before anyone has made one. */
	#chosen: WorkbenchAgentPanelView | null;
	readonly #listeners = new Set<() => void>();
	readonly #mobile: () => boolean;
	/** The Panels whose Agents are starting, which keep what they show until their Agents run. */
	readonly #starting = new Set<string>();
	readonly #storage: WorkbenchLayoutStorage | undefined;
	readonly #switched = new Set<PanelSwitchListener>();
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
		this.#version += 1;
		for (const listener of this.#listeners) listener();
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
	 * Forgets what the Panels show whose Agents left, quietly: those Panels show their terminals, and
	 * an Agent that starts there again shows first as this device's next one does. A Panel whose Agent
	 * is starting keeps its own until the Agent runs.
	 */
	retain(running: ReadonlyMap<string, unknown>): void {
		for (const presentationId of this.#views.keys()) {
			if (running.has(presentationId)) this.#starting.delete(presentationId);
			else if (!this.#starting.has(presentationId)) this.#views.delete(presentationId);
		}
	}

	toggle(presentationId: string): void {
		this.set(
			presentationId,
			this.of(presentationId) === 'conversation' ? 'terminal' : 'conversation',
		);
	}
}
