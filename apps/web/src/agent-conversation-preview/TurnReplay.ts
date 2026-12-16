import type {
	AgentConversation,
	ConversationActivity,
	ConversationEntry,
	ConversationItem,
	ConversationToolStep,
	ConversationTurn,
} from '../agent-conversation-model';
import type { ConversationSnapshot } from '../agent-conversation-view';

/** The longest a replay waits between two moments of its record, in the record's milliseconds. */
const LONGEST_WAIT_MS = 10_000;
/** How fast a message is taken to have been written, in characters a millisecond. */
const WRITTEN_PER_MS = 0.25;

/** One of the turn's items: when it shows, and when the step returns or the message is written. */
interface ScheduledItem {
	readonly item: ConversationItem;
	readonly from: number;
	/** `from` for an item that shows whole; never, for a step its record ends before. */
	readonly to: number;
	/** A message's text, which shows as it is written. */
	readonly text: string | null;
}

/** A step as it stands before it returns: under way, with nothing of its result yet. */
function underWay(step: ConversationToolStep): ConversationToolStep {
	return {
		...step,
		command: step.command === null ? null : { ...step.command, exitCode: null, exitNote: null },
		durationMs: null,
		failure: null,
		images: [],
		matches: null,
		output: null,
		outputCut: null,
		sources: [],
		status: 'running',
		subagent: step.subagent === null ? null : { ...step.subagent, result: null, state: 'running' },
	};
}

/**
 * How much of a message is written by `time`: at least its first character, and never half of a
 * character that takes two code units.
 */
function writtenLength(scheduled: ScheduledItem, text: string, time: number): number {
	const share = (time - scheduled.from) / (scheduled.to - scheduled.from);
	const length = Math.max(1, Math.floor(text.length * share));
	return (text.codePointAt(length - 1) ?? 0) > 0xff_ff ? length + 1 : length;
}

function scheduleOf(turn: ConversationTurn, start: number): readonly ScheduledItem[] {
	const scheduled: { item: ConversationItem; from: number; to: number; text: string | null }[] = [];
	let previous = start;
	for (const item of turn.items) {
		const time = Math.max(previous, item.time ?? previous);
		const text =
			item.kind === 'assistant-message' && item.text.kind === 'inline' ? item.text.text : null;
		let from = time;
		let to = time;
		if (text !== null) {
			from = Math.max(previous, time - text.length / WRITTEN_PER_MS);
		} else if (item.kind === 'thinking') {
			from = Math.max(previous, time - (item.durationMs ?? 0));
		} else if (item.kind === 'tool') {
			// A step whose duration the record does not give returns as the next item shows.
			if (item.status === 'running') to = Number.POSITIVE_INFINITY;
			else to = item.durationMs === null ? Number.NaN : time + item.durationMs;
		}
		scheduled.push({ from, item, text, to });
		// Steps go on side by side; what is written or thought comes one after another.
		previous = item.kind === 'tool' ? from : to;
	}
	for (const [index, entry] of scheduled.entries()) {
		if (Number.isNaN(entry.to)) entry.to = scheduled[index + 1]?.from ?? entry.from;
	}
	return scheduled;
}

const IDLE: ConversationActivity = {
	compactingSince: null,
	label: null,
	retry: null,
	state: 'idle',
	stopping: false,
	turnStartedAt: null,
};

/**
 * One turn of a record played again as if it went on now, by the record's times: each item shows
 * when the record says, a step stays under way until it returns, and a message shows as it is
 * written. A long wait between two moments takes at most `LONGEST_WAIT_MS` of the record's time.
 *
 * Times are the record's. The replay's own clock, which caps the waits, runs from 0 to `length`.
 */
export class TurnReplay {
	readonly #turn: ConversationTurn;
	readonly #prefix: readonly ConversationEntry[];
	readonly #conversation: AgentConversation;
	readonly #schedule: readonly ScheduledItem[];
	readonly #activity: ConversationActivity;
	/** The record's moments at which something changes, and where each falls on the replay's clock. */
	readonly #moments: readonly number[];
	readonly #replayTimes: readonly number[];
	readonly #final: ConversationSnapshot;
	readonly #shown: ConversationItem[] = [];
	readonly #phases: string[] = [];
	#snapshot: ConversationSnapshot | null = null;

	/** Replays `turn`, the entry at `index` of `conversation`. */
	constructor(conversation: AgentConversation, index: number, turn: ConversationTurn) {
		this.#conversation = conversation;
		this.#turn = turn;
		this.#prefix = conversation.entries.slice(0, index);
		const start = turn.startedAt ?? turn.prompt?.time ?? turn.items[0]?.time ?? 0;
		this.#schedule = scheduleOf(turn, start);
		let end = turn.durationMs === null ? start : start + turn.durationMs;
		const moments = new Set([start]);
		for (const { from, to } of this.#schedule) {
			moments.add(from);
			if (Number.isFinite(to)) moments.add(to);
			end = Math.max(end, from, Number.isFinite(to) ? to : from);
		}
		moments.add(end);
		this.#moments = [...moments].sort((one, other) => one - other);
		const replayTimes = [0];
		for (let moment = 1; moment < this.#moments.length; moment += 1) {
			const gap = (this.#moments[moment] ?? 0) - (this.#moments[moment - 1] ?? 0);
			replayTimes.push((replayTimes[moment - 1] ?? 0) + Math.min(gap, LONGEST_WAIT_MS));
		}
		this.#replayTimes = replayTimes;
		this.#activity = { ...IDLE, state: 'working', turnStartedAt: start };
		this.#final = {
			activity: IDLE,
			conversation: { ...conversation, entries: [...this.#prefix, turn] },
			placeholderHeight: null,
		};
	}

	/** How long the replay lasts on its own clock, in milliseconds. */
	get length(): number {
		return this.#replayTimes.at(-1) ?? 0;
	}

	/** The record's time at `replayTime` on the replay's clock. */
	timeAt(replayTime: number): number {
		const index = this.#segmentOf(this.#replayTimes, replayTime);
		const from = this.#replayTimes[index] ?? 0;
		const to = this.#replayTimes[index + 1];
		const moment = this.#moments[index] ?? 0;
		const next = this.#moments[index + 1];
		if (to === undefined || next === undefined || to === from) return moment;
		return moment + ((replayTime - from) * (next - moment)) / (to - from);
	}

	/** Where the record's `time` falls on the replay's clock. */
	replayTimeOf(time: number): number {
		const index = this.#segmentOf(this.#moments, time);
		const moment = this.#moments[index] ?? 0;
		const next = this.#moments[index + 1];
		const from = this.#replayTimes[index] ?? 0;
		const to = this.#replayTimes[index + 1];
		if (to === undefined || next === undefined || next === moment) return from;
		return from + ((time - moment) * (to - from)) / (next - moment);
	}

	/** The record's next moment after `time` at which something changes; the end after the last. */
	nextMoment(time: number): number {
		return this.#moments.find((moment) => moment > time) ?? this.#moments.at(-1) ?? time;
	}

	/** The conversation as it stood at the record's `time`, the same object while nothing changed. */
	at(time: number): ConversationSnapshot {
		if (time >= (this.#moments.at(-1) ?? 0)) return this.#final;
		const items: ConversationItem[] = [];
		let changed = this.#snapshot === null;
		for (const [index, scheduled] of this.#schedule.entries()) {
			if (scheduled.from > time) break;
			const phase = this.#phaseOf(scheduled, time);
			let shown = this.#shown[index];
			if (shown === undefined || this.#phases[index] !== phase) {
				shown = this.#itemAt(scheduled, time);
				this.#shown[index] = shown;
				this.#phases[index] = phase;
				changed = true;
			}
			items.push(shown);
		}
		const previous = this.#snapshot;
		if (!changed && previous !== null && items.length === this.#shownCount(previous)) {
			return previous;
		}
		const turn: ConversationTurn = { ...this.#turn, durationMs: null, ending: null, items };
		const snapshot: ConversationSnapshot = {
			activity: this.#activity,
			conversation: { ...this.#conversation, entries: [...this.#prefix, turn] },
			placeholderHeight: null,
		};
		this.#snapshot = snapshot;
		return snapshot;
	}

	#shownCount(snapshot: ConversationSnapshot): number {
		const turn = snapshot.conversation.entries.at(-1);
		return turn?.kind === 'turn' ? turn.items.length : 0;
	}

	#phaseOf(scheduled: ScheduledItem, time: number): string {
		if (time >= scheduled.to) return 'done';
		if (scheduled.text === null) return 'under way';
		return String(writtenLength(scheduled, scheduled.text, time));
	}

	#itemAt(scheduled: ScheduledItem, time: number): ConversationItem {
		const { item, text } = scheduled;
		if (time >= scheduled.to) return item;
		if (item.kind === 'tool') return underWay(item);
		if (item.kind !== 'assistant-message' || text === null) return item;
		return {
			...item,
			text: { kind: 'inline', text: text.slice(0, writtenLength(scheduled, text, time)) },
			writing: true,
		};
	}

	/** The index of the segment of the ascending `times` that holds `time`. */
	#segmentOf(times: readonly number[], time: number): number {
		let low = 0;
		let high = times.length - 1;
		while (low < high) {
			const middle = Math.ceil((low + high) / 2);
			if ((times[middle] ?? 0) <= time) low = middle;
			else high = middle - 1;
		}
		return low;
	}
}
