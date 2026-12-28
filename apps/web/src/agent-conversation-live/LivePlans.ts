import {
	asMessage,
	type AgentConversation,
	type ApprovalOption,
	type ConversationItem,
	type ConversationTurn,
	type PendingPlanReview,
} from '../agent-conversation-model';
import type { PendingAnswer } from '../agent-conversation-view';
import type { LiveAnswerResult, LiveSendResult } from './agent-conversation-live-contract';
import { answerResult } from './answerResult';
import type { LiveInterfaceReading } from './live-interface-contract';
import type { LiveDriver } from './LiveDriver';
import type { LivePageWatch } from './LivePageWatch';

const NONE: readonly PendingPlanReview[] = [];
const DONE: LiveAnswerResult = { kind: 'done' };
const CHANGED = { kind: 'refused', reason: 'state-changed' } as const;
const BUSY: LiveAnswerResult = { kind: 'refused', reason: 'busy' };

/** The most files the Session takes decisions on at once. */
const MOST_TOGETHER = 16;

/** What Antigravity CLI takes of a file it wrote for the person: their approval, or not. */
const OPTIONS: readonly ApprovalOption[] = [
	{
		danger: false,
		id: 'approve',
		kind: 'allow-once',
		original: '',
		scope: null,
		writesAgentConfig: false,
	},
	{
		danger: false,
		id: 'reject',
		kind: 'reject-with-feedback',
		original: '',
		scope: null,
		writesAgentConfig: false,
	},
];

/** A plan the Agent's record says waits for the person. */
interface AwaitedPlan {
	/** The plan's item in the conversation. */
	readonly id: string;
	/** What the Agent calls it, its file's name. */
	readonly name: string;
	readonly at: number;
}

/** What the person decided on a plan, and what they want changed where they said so. */
interface Decided {
	readonly approved: boolean;
	readonly note: string | null;
}

/** What the person decided on plans that wait for a decision on others, by the plan's item. */
export type PlansDecided = ReadonlyMap<string, Decided>;

const NOTHING_DECIDED: PlansDecided = new Map();

function awaitedIn({ entries }: AgentConversation): readonly AwaitedPlan[] {
	return entries.flatMap((entry) =>
		entry.kind !== 'turn'
			? []
			: entry.items.flatMap((item): AwaitedPlan[] =>
					item.kind === 'plan' && item.review === 'awaiting' && item.name !== null
						? [{ at: item.time ?? Date.now(), id: item.id, name: item.name }]
						: [],
				),
	);
}

/**
 * How many documents the Agent wrote since the person's last message that it says need no answer,
 * which its screen may count among those to review.
 */
function unaskedIn({ entries }: AgentConversation): number {
	let count = 0;
	for (const entry of entries) {
		if (entry.kind !== 'turn') continue;
		if (!entry.continued) count = 0;
		for (const item of entry.items) {
			if (item.kind === 'user-message') count = 0;
			else if (item.kind === 'plan' && item.review === null && item.name !== null) count += 1;
		}
	}
	return count;
}

/**
 * The plans Antigravity CLI waits for the person to review, each with a card once the Agent rests, as
 * it takes no review before. It takes the decisions on all of them at once, so those made here wait
 * for the last one; and any message passes over what still waits, so they go before one does. What
 * the person wants changed goes as their message, on which the Agent writes the plan anew.
 */
export class LivePlans {
	#awaited: readonly AwaitedPlan[] = [];
	readonly #changed: () => void;
	/**
	 * How many files wait for the person now, as the Agent's screen counts them: none while it works,
	 * as it takes no review then; null while the screen has not said.
	 */
	#count: number | null = null;
	/** What the person decided here that the Agent's record does not tell yet, by the plan's item. */
	readonly #decided: Map<string, Decided>;
	readonly #driver: LiveDriver;
	readonly #pages: LivePageWatch;
	/** Sends a message from the person. */
	readonly #say: (text: string) => Promise<LiveSendResult>;
	/** The plan whose answer sends them all, while they are on their way. */
	#sending: string | null = null;
	/** The turns as they show, each the same for as long as nothing changes about its plans. */
	#turns = new WeakMap<ConversationTurn, ConversationTurn>();
	/** How many documents there are to read only, which the screen may count too. */
	#unasked = 0;

	constructor(
		driver: LiveDriver,
		pages: LivePageWatch,
		changed: () => void,
		say: (text: string) => Promise<LiveSendResult>,
		decided = NOTHING_DECIDED,
	) {
		this.#changed = changed;
		this.#decided = new Map(decided);
		this.#driver = driver;
		this.#pages = pages;
		this.#say = say;
	}

	/** Takes what the Session reads of the Agent's screen now, which says what waits by its input box. */
	read(reading: LiveInterfaceReading): void {
		if (reading.kind === 'none') this.#counted(null);
		if (reading.kind !== 'read' || reading.surface.kind !== 'main') return;
		this.#counted(reading.surface.busy ? 0 : reading.surface.reviews);
	}

	/** What the person decided that did not go to the Agent yet, for another feed of the conversation. */
	decided(): PlansDecided {
		return this.holds() ? new Map(this.#decided) : NOTHING_DECIDED;
	}

	/** Takes the conversation as its record now has it. */
	recorded(conversation: AgentConversation): void {
		this.#awaited = awaitedIn(conversation);
		this.#unasked = unaskedIn(conversation);
		const ids = new Set(this.#awaited.map(({ id }) => id));
		// What the record tells takes the place of what was decided here.
		for (const id of this.#decided.keys()) if (!ids.has(id)) this.#decided.delete(id);
	}

	/** The plans that wait for the person to decide. */
	pending(): readonly PendingPlanReview[] {
		if (this.#sending === null && (!this.#told() || this.#covered())) return NONE;
		return this.#awaited.flatMap(({ at, id, name }): PendingPlanReview[] => {
			if (this.#decided.has(id) && id !== this.#sending) return [];
			return [
				{
					blocking: true,
					createdAt: at,
					cursor: null,
					expiresAt: null,
					id: `plan-${id}`,
					kind: 'plan-review',
					origin: { kind: 'main' },
					review: { name, options: OPTIONS, planItemId: id },
					state: this.#sending === null ? 'open' : 'submitting',
				},
			];
		});
	}

	/**
	 * How many files wait that no card here asks about, for which the Agent calls for the person all the
	 * same: ones its record does not tell of, or only ones it says need no answer.
	 */
	untold(): number {
		return this.#sending !== null || this.#told() ? 0 : (this.#count ?? 0);
	}

	/** Whether a request is one of these. */
	asks(requestId: string): boolean {
		return this.#asked(requestId) !== undefined;
	}

	async answer({ note, optionId, requestId }: PendingAnswer): Promise<LiveAnswerResult> {
		const plan = this.#asked(requestId);
		if (plan === undefined || !this.#told()) return CHANGED;
		if (this.#sending !== null || this.#decided.has(plan.id)) return BUSY;
		this.#decided.set(plan.id, { approved: optionId === 'approve', note });
		this.#turns = new WeakMap();
		if (this.#awaited.every(({ id }) => this.#decided.has(id))) return this.#send(plan.id);
		this.#changed();
		return DONE;
	}

	/** Whether the person decided on some of the plans here, which wait for the others. */
	holds(): boolean {
		return this.#sending === null && this.#decided.size > 0 && this.#told();
	}

	/** Sends what the person decided so far, before a message of theirs passes over the others. */
	async sendHeld(): Promise<void> {
		const last = this.#awaited.filter(({ id }) => this.#decided.has(id)).at(-1);
		if (last !== undefined && this.holds()) await this.#send(last.id);
	}

	/**
	 * `turn` with what the person decided here on its plans; one the Agent does not ask about now, as
	 * it still works or passed over it, waits for nobody.
	 */
	shown(turn: ConversationTurn): ConversationTurn {
		if (this.#count !== 0 && this.#decided.size === 0) return turn;
		let shown = this.#turns.get(turn);
		if (shown === undefined) {
			const items = turn.items.map((item) => this.#stands(item));
			const same = items.every((item, index) => item === turn.items[index]);
			shown = same ? turn : { ...turn, items };
			this.#turns.set(turn, shown);
		}
		return shown;
	}

	#counted(count: number | null): void {
		if (count === this.#count) return;
		this.#count = count;
		this.#turns = new WeakMap();
	}

	/** `item` with where the person stands on it, where it is a plan that waits by the record alone. */
	#stands(item: ConversationItem): ConversationItem {
		if (item.kind !== 'plan' || item.review !== 'awaiting') return item;
		const decided = this.#decided.get(item.id);
		if (decided === undefined) return this.#count === 0 ? { ...item, review: null } : item;
		if (decided.note !== null) return { ...item, review: null };
		return { ...item, review: decided.approved ? 'approved' : 'rejected' };
	}

	#asked(requestId: string): AwaitedPlan | undefined {
		return this.#awaited.find(({ id }) => `plan-${id}` === requestId);
	}

	/** Whether the Agent asks for reviews, and its record tells of all of them, each by its own name. */
	#told(): boolean {
		const { length } = this.#awaited;
		return (
			length > 0 &&
			length <= MOST_TOGETHER &&
			(length === this.#count || length + this.#unasked === this.#count) &&
			length === new Set(this.#awaited.map(({ name }) => name)).size
		);
	}

	/** Whether something of the Agent's stands in the place of its input box. */
	#covered(): boolean {
		return this.#pages.page() !== null || this.#pages.unread() !== null;
	}

	/** Sends every decision made, the last one on `planId`; where that fails, they are to make again. */
	async #send(planId: string): Promise<LiveAnswerResult> {
		const plans = this.#awaited;
		this.#sending = planId;
		this.#changed();
		const decided = plans.flatMap((plan) => {
			const one = this.#decided.get(plan.id);
			return one === undefined ? [] : [{ ...one, name: plan.name }];
		});
		const result = await this.#carryOut(decided, plans.length > 1);
		if (result.kind !== 'done') this.#decided.clear();
		this.#sending = null;
		this.#turns = new WeakMap();
		this.#changed();
		return result;
	}

	async #carryOut(
		decided: readonly (Decided & Pick<AwaitedPlan, 'name'>)[],
		several: boolean,
	): Promise<LiveAnswerResult> {
		const notes: string[] = [];
		const decisions: { approve: boolean; name: string }[] = [];
		for (const { approved, name, note } of decided) {
			if (note === null) decisions.push({ approve: approved, name });
			else notes.push(several ? `${name}: ${note}` : note);
		}
		if (decisions.length > 0) {
			const result = answerResult(await this.#driver.act({ decisions, kind: 'review' }));
			if (result.kind !== 'done') return result;
		}
		if (notes.length === 0) return DONE;
		const words = notes.join('\n');
		const said = await this.#say(words);
		if (said.kind !== 'refused') return DONE;
		// With the decisions sent there is nothing left to answer, and the words are the person's again.
		if (decisions.length === 0) return said;
		this.#driver.handBack([asMessage(words)]);
		return DONE;
	}
}
