import type { MessageDescriptor } from '@orchbee/i18n';

import type { ConversationActions, ConversationSnapshot } from '../agent-conversation-view';
import type { PreviewNotice } from './PreviewNotice';

/** The groups the page lists scenarios in, by what each tries out. */
export type PreviewScenarioArea =
	| 'agent-page'
	| 'approval'
	| 'async-question'
	| 'composer'
	| 'conversation'
	| 'plan'
	| 'question'
	| 'running';

/**
 * What the page takes away from a scenario's Agent, to see the view without it: nothing, its list of
 * models, its stop, or its taking messages while it works.
 */
export type ScenarioCapabilities = 'no-model-list' | 'no-queue' | 'no-stop' | 'scenario';

/**
 * A conversation written by hand in a state that records seldom or never hold, such as an approval to
 * answer, a queue, or a model that fails to change, to show and to go through by keyboard.
 */
export interface PreviewScenario {
	/** Unique among the scenarios. */
	readonly id: string;
	readonly area: PreviewScenarioArea;
	readonly title: MessageDescriptor;
	/** Sets the scenario up, afresh each time it is chosen. */
	readonly start: (stage: ScenarioStage) => ScenarioSetup;
	/**
	 * The files the made-up Agent's folder holds, as its messages name them, which open from them as
	 * names of files the application found; none if left out.
	 */
	readonly files?: readonly string[] | undefined;
}

/** What a scenario holds when it starts, and what it takes from the person. */
interface ScenarioSetup {
	readonly snapshot: ConversationSnapshot;
	readonly actions: Partial<ConversationActions>;
}

/**
 * What a scenario's actions and timers act on: the conversation its view shows, which they change as
 * an Agent would, and the page's clock. Nothing they ask for happens once the scenario is left.
 */
export interface ScenarioStage {
	readonly now: () => number;
	/** What the conversation holds now, once the scenario has started. */
	readonly current: () => ConversationSnapshot;
	/** Changes what the conversation holds, which the view shows at the next frame. */
	readonly update: (change: (snapshot: ConversationSnapshot) => ConversationSnapshot) => void;
	/** Runs `task` once `ms` have passed. */
	readonly after: (ms: number, task: () => void) => void;
	/** Settles with `value` once `ms` have passed, as an Agent that takes that long to answer. */
	readonly reply: <Value>(ms: number, value: Value) => Promise<Value>;
	/** Says over the view, for a few seconds, that the page cannot do what the person pressed. */
	readonly say: PreviewNotice['say'];
}
