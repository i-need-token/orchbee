import type { ConversationControl } from '../agent-conversation-model';
import type {
	ConversationActions,
	ConversationFeed,
	ConversationSnapshot,
} from '../agent-conversation-view';
import { scenarioDraft, scenarioSend } from './composer-scenario-agent';
import type {
	PreviewScenario,
	ScenarioCapabilities,
	ScenarioIsland,
	ScenarioStage,
} from './preview-scenario';

/** Whether the control is the model's and the Agent gives a list of them. */
function listsModels({ category, list, options }: ConversationControl): boolean {
	return category === 'model' && (options !== null || list !== null);
}

/** A model control as an Agent that gives no list of models reports it: its value by name alone. */
function withoutList(control: ConversationControl): ConversationControl {
	if (!listsModels(control)) return control;
	const { current } = control;
	const name =
		current.kind === 'other'
			? current.name
			: (control.options?.find(({ id }) => id === current.optionId)?.original ?? null);
	return { ...control, current: { kind: 'other', name }, list: null, options: null };
}

/** What the scenario's Agent holds once the page took away what `capabilities` says. */
function limited(
	snapshot: ConversationSnapshot,
	capabilities: ScenarioCapabilities,
): ConversationSnapshot {
	switch (capabilities) {
		case 'no-model-list':
			return snapshot.controls.some(listsModels)
				? { ...snapshot, controls: snapshot.controls.map(withoutList) }
				: snapshot;
		case 'no-queue':
			return snapshot.capabilities.busySendModes.length === 0
				? snapshot
				: { ...snapshot, capabilities: { ...snapshot.capabilities, busySendModes: [] } };
		case 'no-stop': {
			// An Agent that cannot stop cannot stop before a message either.
			const busySendModes = snapshot.capabilities.busySendModes.filter(
				(mode) => mode !== 'stop-and-send',
			);
			return busySendModes.length === snapshot.capabilities.busySendModes.length
				? snapshot
				: { ...snapshot, capabilities: { ...snapshot.capabilities, busySendModes } };
		}
		case 'scenario':
			return snapshot;
	}
}

/**
 * What a scenario's Agent takes, its own actions over what any running Agent takes from the input
 * box: a draft it keeps, and messages.
 */
function withInputBox(
	stage: ScenarioStage,
	actions: Partial<ConversationActions>,
): Partial<ConversationActions> {
	return { ...scenarioDraft(''), send: scenarioSend(stage, { kind: 'taken' }), ...actions };
}

/** What the scenario's Agent takes once the page took away what `capabilities` says. */
function limitedActions(
	actions: Partial<ConversationActions>,
	capabilities: ScenarioCapabilities,
): Partial<ConversationActions> {
	switch (capabilities) {
		case 'no-queue': {
			const {
				editQueued: _edit,
				removeQueued: _remove,
				sendQueuedNow: _sendNow,
				...kept
			} = actions;
			return kept;
		}
		case 'no-stop': {
			const { stop: _stop, ...kept } = actions;
			return kept;
		}
		case 'no-model-list':
		case 'scenario':
			return actions;
	}
}

/**
 * A scenario's conversation as its view takes it: what the scenario set up, changed by its timers and
 * by what the person does, and word of the changes at most once a frame, as from a running Agent.
 */
export class ScenarioFeed implements ConversationFeed {
	readonly #view: Window;
	readonly #listeners = new Set<() => void>();
	readonly #timers = new Set<number>();
	readonly #capabilities: ScenarioCapabilities;
	#snapshot: ConversationSnapshot;
	#frame: number | null = null;
	#left = false;
	readonly actions: Partial<ConversationActions>;
	/** What the scenario's Agent draws itself; null for nothing. */
	readonly island: ScenarioIsland | null;

	constructor(view: Window, scenario: PreviewScenario, capabilities: ScenarioCapabilities) {
		this.#view = view;
		this.#capabilities = capabilities;
		const stage: ScenarioStage = {
			after: (ms, task) => this.#after(ms, task),
			current: () => this.#snapshot,
			now: () => Date.now(),
			reply: (ms, value) => new Promise((resolve) => this.#after(ms, () => resolve(value))),
			update: (change) => this.#update(change),
		};
		const setup = scenario.start(stage);
		this.#snapshot = limited(setup.snapshot, capabilities);
		this.actions = limitedActions(withInputBox(stage, setup.actions), capabilities);
		this.island = setup.island ?? null;
	}

	readonly current = (): ConversationSnapshot => this.#snapshot;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	readonly now = (): number => Date.now();

	/** Stops the scenario's timers, so that nothing changes it any more. */
	leave(): void {
		this.#left = true;
		for (const timer of this.#timers) this.#view.clearTimeout(timer);
		this.#timers.clear();
		if (this.#frame !== null) this.#view.cancelAnimationFrame(this.#frame);
		this.#frame = null;
	}

	#after(ms: number, task: () => void): void {
		if (this.#left) return;
		const timer = this.#view.setTimeout(() => {
			this.#timers.delete(timer);
			task();
		}, ms);
		this.#timers.add(timer);
	}

	#update(change: (snapshot: ConversationSnapshot) => ConversationSnapshot): void {
		if (this.#left) return;
		this.#snapshot = limited(change(this.#snapshot), this.#capabilities);
		this.#frame ??= this.#view.requestAnimationFrame(() => {
			this.#frame = null;
			for (const listener of this.#listeners) listener();
		});
	}
}
