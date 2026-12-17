import type {
	AgentConversationSource,
	BackgroundTask,
	ConversationLink,
	ConversationSubagentState,
} from '../agent-conversation-model';
import { LiveTranscript, type LiveTranscriptClient } from '../agent-transcripts';
import type { LiveSubagentRecords } from './agent-conversation-live-contract';
import { endedWithEarlierRun } from './endedWithEarlierRun';
import { readRecord } from './readRecord';
import { recordedSubagentState } from './recordedSubagentState';

/** How many subagents' records are followed at once, each on a stream of those the window shares. */
const MAXIMUM_FOLLOWED = 8;

/** A subagent whose state its main conversation leaves open. */
interface OpenSubagent {
	/** Whether it worked for an earlier run of the Agent, with which its work ended. */
	readonly earlier: boolean;
	readonly link: ConversationLink;
	/** When it was last set to work, after which what its record said before no longer counts. */
	readonly since: number | null;
	readonly stepId: string;
	/** Ends the follow of its record; null while it is not followed. */
	stop: (() => void) | null;
	/** Whether its record said how it ended, or cannot be read, so nothing more comes of it. */
	settled: boolean;
	/** What its record says; null where it does not say. */
	state: ConversationSubagentState | null;
}

interface SubagentStatesOptions {
	readonly client: LiveTranscriptClient;
	readonly records: LiveSubagentRecords;
	readonly source: AgentConversationSource;
	readonly workspace: string | null;
	/** Takes the states the records tell, by the step that started each subagent, whenever they change. */
	readonly told: (states: ReadonlyMap<string, ConversationSubagentState>) => void;
}

function sameStates(
	one: ReadonlyMap<string, ConversationSubagentState>,
	other: ReadonlyMap<string, ConversationSubagentState>,
): boolean {
	if (one.size !== other.size) return false;
	for (const [stepId, state] of one) if (other.get(stepId) !== state) return false;
	return true;
}

/**
 * How the subagents stand whose states their main conversation leaves open, as one that handed its
 * work back without the Agent being told that it stopped: each one's own record is read, those set to
 * work last first, and followed only until it says how the subagent ended.
 */
export class SubagentStates {
	#disposed = false;
	readonly #open = new Map<string, OpenSubagent>();
	readonly #options: SubagentStatesOptions;
	#states: ReadonlyMap<string, ConversationSubagentState> = new Map();

	constructor(options: SubagentStatesOptions) {
		this.#options = options;
	}

	/**
	 * What the main conversation says now goes on in the background, whose open subagents are read, and
	 * when the Agent's present run started.
	 */
	watch(background: readonly BackgroundTask[], agentStartedAt: number | null): void {
		if (this.#disposed) return;
		const { source } = this.#options;
		const open = new Map(
			background
				.filter(({ kind, state }) => kind === 'subagent' && state === 'unknown')
				.map((task) => [task.id, task]),
		);
		for (const [id, subagent] of this.#open) {
			const task = open.get(id);
			if (
				task !== undefined &&
				task.startedAt === subagent.since &&
				endedWithEarlierRun(task, source, agentStartedAt) === subagent.earlier
			) {
				continue;
			}
			subagent.stop?.();
			this.#open.delete(id);
		}
		for (const [id, task] of open) {
			const { conversation: link, startedAt: since, stepId } = task;
			if (link === null || stepId === null || this.#open.has(id)) continue;
			const earlier = endedWithEarlierRun(task, source, agentStartedAt);
			this.#open.set(id, {
				earlier,
				link,
				settled: false,
				since,
				state: null,
				stepId,
				stop: null,
			});
		}
		this.#advance();
	}

	dispose(): void {
		this.#disposed = true;
		for (const { stop } of this.#open.values()) stop?.();
		this.#open.clear();
	}

	/** Follows as many of the records left to read as may be at once, and tells what is known. */
	#advance(): void {
		if (this.#disposed) return;
		const open = [...this.#open.values()];
		let followed = open.filter(({ stop }) => stop !== null).length;
		for (const subagent of [...open].reverse()) {
			if (followed >= MAXIMUM_FOLLOWED) break;
			if (subagent.settled || subagent.stop !== null) continue;
			this.#follow(subagent);
			followed += 1;
		}
		const states = new Map<string, ConversationSubagentState>();
		for (const { state, stepId } of open) if (state !== null) states.set(stepId, state);
		if (sameStates(this.#states, states)) return;
		this.#states = states;
		this.#options.told(states);
	}

	#follow(subagent: OpenSubagent): void {
		const { client, records, source, workspace } = this.#options;
		const { link } = subagent;
		const settle = (state: ConversationSubagentState | null): void => {
			if (subagent.settled) return;
			subagent.settled = true;
			subagent.state = state;
			subagent.stop?.();
			subagent.stop = null;
			this.#advance();
		};
		const transcript = new LiveTranscript(
			client,
			source,
			{ id: link.id, title: null, workspace },
			{
				conversation: (own) => {
					const state = recordedSubagentState(own);
					if (state !== null && state !== 'running') {
						settle(state);
						return;
					}
					if (subagent.earlier) {
						settle('stopped');
						return;
					}
					subagent.state = state;
					this.#advance();
				},
				failed: () => settle(null),
			},
		);
		// The record may settle it before the follow is in hand, which then ends at once.
		const stopReading = readRecord(
			records.follow(link),
			({ file, size }) => transcript.update(file, size),
			() => settle(null),
		);
		const stop = (): void => {
			stopReading();
			transcript.dispose();
		};
		if (subagent.settled) stop();
		else subagent.stop = stop;
	}
}
