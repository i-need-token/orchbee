import { agentConversationPreviewMessages } from '@orchbee/i18n';

import { screenText } from '../agent-conversation-model';
import type { AgentConversationViewPorts } from '../agent-conversation-view';
import type {
	OpenedTranscript,
	OpenedTranscriptState,
	PreviewMessagePorts,
} from './OpenedTranscript';
import type { PreviewReplay, PreviewReplayState } from './PreviewReplay';
import type { PreviewScenario, ScenarioCapabilities } from './preview-scenario';
import type { PreviewNotice } from './PreviewNotice';
import { drawnPicture } from './drawnPicture';
import { ScenarioFeed } from './ScenarioFeed';

export type PreviewScenarioState =
	| { readonly kind: 'none' }
	| {
			readonly kind: 'shown';
			readonly scenario: PreviewScenario;
			readonly feed: ScenarioFeed;
			readonly ports: AgentConversationViewPorts;
			/** Tells one start of a scenario from the next, each of which shows in a view of its own. */
			readonly serial: number;
	  };

/** Whether the person asked for the record anew: opened one, or asked for a place in the one shown. */
function recordAsked(previous: OpenedTranscriptState, next: OpenedTranscriptState): boolean {
	if (next.kind === 'opening') return previous.kind !== 'opening';
	return (
		next.kind === 'shown' &&
		next.revealRequest !== null &&
		(previous.kind !== 'shown' || previous.revealRequest !== next.revealRequest)
	);
}

/**
 * The scenario the page shows in place of a record. Each choice starts one afresh; it gives way to
 * the record once the person opens one, asks for a place in it, or starts a replay.
 */
export class PreviewScenarios {
	readonly #view: Window;
	readonly #notice: PreviewNotice;
	readonly #ports: AgentConversationViewPorts;
	readonly #listeners = new Set<() => void>();
	#state: PreviewScenarioState = { kind: 'none' };
	#capabilities: ScenarioCapabilities = 'scenario';
	#serial = 0;

	constructor(view: Window, messagePorts: PreviewMessagePorts, notice: PreviewNotice) {
		this.#view = view;
		this.#notice = notice;
		this.#ports = {
			...messagePorts,
			// A scenario's conversation holds its text in full and links to no other.
			canOpenConversation: () => false,
			followConversation: () => () => undefined,
			openConversation: () => undefined,
			readContent: () => Promise.resolve({ kind: 'unreadable' }),
			readImage: async (path) => {
				const picture = await drawnPicture(view, path);
				return picture === null ? { kind: 'unreadable' } : { kind: 'picture', picture };
			},
			// No issue opens for a screen that is made up.
			reportScreen: (_agent, { rows }) =>
				view.navigator.clipboard.writeText(screenText(rows)).then(
					() => true,
					() => false,
				),
			showTerminal: () => notice.say(agentConversationPreviewMessages.terminalUnopenable),
		};
	}

	readonly state = (): PreviewScenarioState => this.#state;

	/** What the page takes away from each scenario's Agent. */
	readonly capabilities = (): ScenarioCapabilities => this.#capabilities;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Takes `capabilities` away from each scenario's Agent, starting the one that shows afresh. */
	limit(capabilities: ScenarioCapabilities): void {
		if (capabilities === this.#capabilities) return;
		this.#capabilities = capabilities;
		if (this.#state.kind === 'shown') this.choose(this.#state.scenario);
		else for (const listener of this.#listeners) listener();
	}

	/** Starts `scenario` afresh in place of what shows. */
	choose(scenario: PreviewScenario): void {
		this.#leaveShown();
		this.#serial += 1;
		const { files } = scenario;
		this.#set({
			feed: new ScenarioFeed(this.#view, scenario, this.#capabilities, this.#notice),
			kind: 'shown',
			// The page reads no files: a scenario's messages name those its made-up folder holds.
			ports:
				files === undefined
					? this.#ports
					: { ...this.#ports, probeFile: (name) => Promise.resolve(files.includes(name)) },
			scenario,
			serial: this.#serial,
		});
	}

	/** Shows the record again. */
	leave(): void {
		if (this.#state.kind === 'none') return;
		this.#leaveShown();
		this.#set({ kind: 'none' });
	}

	/** Leaves the scenario each time the person asks for the record or its replay; returns what stops it. */
	followRecord(opened: OpenedTranscript, replay: PreviewReplay): () => void {
		let record: OpenedTranscriptState = opened.state();
		let replayed: PreviewReplayState = replay.state();
		const stopRecord = opened.subscribe(() => {
			const next = opened.state();
			if (recordAsked(record, next)) this.leave();
			record = next;
		});
		const stopReplay = replay.subscribe(() => {
			const next = replay.state();
			if (next.replay !== null && next.replay.serial !== replayed.replay?.serial) this.leave();
			replayed = next;
		});
		return () => {
			stopRecord();
			stopReplay();
		};
	}

	#leaveShown(): void {
		if (this.#state.kind === 'shown') this.#state.feed.leave();
	}

	#set(state: PreviewScenarioState): void {
		this.#state = state;
		for (const listener of this.#listeners) listener();
	}
}
