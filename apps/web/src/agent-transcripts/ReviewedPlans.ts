import type {
	ConversationEntry,
	ConversationItem,
	ConversationPlan,
	ConversationRequestRecord,
	ConversationText,
	ConversationTurn,
} from '../agent-conversation-model';
import { OWN_AGENT, recordedOption } from './recorded-requests';

/** What the person decided on a file the Agent asked them to review, by the file's name. */
interface PlanDecision {
	readonly approved: boolean;
	readonly name: string;
}

/** A document the Agent writes for the person: one it asks them to review, or one to read only. */
export type WrittenDocument = 'asks' | 'informs';

/** A text of a file that an edit puts another in the place of, wherever the file has it. */
export interface TextEdit {
	readonly replacement: string;
	readonly target: string;
}

/** A change a call makes to a file, and what document for the person the file is; null for none. */
type FileChange = {
	readonly document: WrittenDocument | null;
	readonly path: string;
} &
	/** `content` goes to the file's end, on a line of its own. */
	(
		| { readonly content: string; readonly kind: 'append' }
		| { readonly edits: readonly TextEdit[]; readonly kind: 'edit' }
		/** `text` is `whole` as the conversation carries it. */
		| { readonly kind: 'write'; readonly text: ConversationText; readonly whole: string }
	);

/** A document as a call wrote it. */
interface WrittenPlan {
	readonly document: WrittenDocument;
	readonly path: string;
	/** Null where a call changed a text that is not at hand, so that no plan can show it. */
	readonly text: ConversationText | null;
	/** The plan as it showed last, which stays the same while nothing about it changes. */
	shown: ConversationPlan | null;
}

type PlanReview = ConversationPlan['review'];

/** A line of the message Antigravity CLI writes for the person as they decided on such files. */
const DECISION = /^\[(Approved|Rejected)\] (\S.*)$/u;

/**
 * `text` with all of `edits` made, each of which names what it replaces as `text` has it; null where
 * it lacks one of them, or two would change the same part.
 */
function editedText(text: string, edits: readonly TextEdit[]): string | null {
	const parts: { readonly at: number; readonly edit: TextEdit }[] = [];
	for (const edit of edits) {
		const { target } = edit;
		let at = target === '' ? -1 : text.indexOf(target);
		if (at < 0) return null;
		for (; at >= 0; at = text.indexOf(target, at + target.length)) parts.push({ at, edit });
	}
	parts.sort((one, other) => one.at - other.at);
	let edited = '';
	let from = 0;
	for (const { at, edit } of parts) {
		if (at < from) return null;
		edited += text.slice(from, at) + edit.replacement;
		from = at + edit.target.length;
	}
	return edited + text.slice(from);
}

/** The decisions a message from the person consists of; none where it says anything else. */
function decisionsIn(text: string): readonly PlanDecision[] {
	const decisions: PlanDecision[] = [];
	for (const line of text.split('\n')) {
		const said = line.trim();
		if (said === '') continue;
		const [, decided, name] = DECISION.exec(said) ?? [];
		if (name === undefined) return [];
		decisions.push({ approved: decided === 'Approved', name });
	}
	return decisions;
}

function fileName(path: string): string {
	return path.slice(Math.max(path.lastIndexOf('/'), path.lastIndexOf('\\')) + 1);
}

/**
 * The documents Antigravity CLI writes for the person, most of them to review before it goes on, each
 * of which shows as a plan in the place of the call that wrote it. One to review waits until the
 * person's next message, which says what they decided or passes over it, after which the Agent asks no
 * more.
 */
export class ReviewedPlans {
	/** The calls on their way that change such a file, by their steps. */
	readonly #changes = new Map<ConversationItem, FileChange>();
	/** What the person decided, by the line that tells it. */
	readonly #decisions = new Map<ConversationItem, PlanDecision>();
	/** The files the calls wrote, by their steps. */
	readonly #plans = new Map<ConversationItem, WrittenPlan>();
	/** The whole text of each file as it stands, which an edit names only a part of; null for one unknown. */
	readonly #texts = new Map<string, string | null>();

	/** `step` is a call that is to change a file. */
	changes(step: ConversationItem, change: FileChange): void {
		if (change.document !== null || this.#texts.has(change.path)) this.#changes.set(step, change);
	}

	/** The result of `step` is here: whether it `worked`. */
	settled(step: ConversationItem, worked: boolean): void {
		const change = this.#changes.get(step);
		this.#changes.delete(step);
		if (change === undefined || !worked) return;
		const { document, path } = change;
		const whole = this.#textAfter(change);
		this.#texts.set(path, whole);
		if (document === null) return;
		let text: ConversationText | null = null;
		if (change.kind === 'write') text = change.text;
		else if (whole !== null) text = { kind: 'inline', text: whole };
		this.#plans.set(step, { document, path, shown: null, text });
	}

	/**
	 * The lines that tell what the person decided, in the place of the message `id` that Antigravity CLI
	 * wrote for it; none for a message of the person's own.
	 */
	decided(id: string, time: number | null, text: string): readonly ConversationRequestRecord[] {
		const decisions = decisionsIn(text);
		return decisions.map((decision, index) => {
			const { approved, name } = decision;
			const record: ConversationRequestRecord = {
				blocking: true,
				id: `${id}.${String(index)}`,
				kind: 'request',
				origin: OWN_AGENT,
				outcome: 'answered',
				request: {
					kind: 'plan-review',
					name,
					note: null,
					option: recordedOption(approved ? 'allow-once' : 'reject'),
					planItemId: null,
				},
				time,
			};
			this.#decisions.set(record, decision);
			return record;
		});
	}

	/** `entries` with the plans in the place of the calls that wrote them, and where each stands. */
	placed(entries: readonly ConversationEntry[]): readonly ConversationEntry[] {
		if (this.#plans.size === 0) return entries;
		const reviews = new Map<ConversationItem, PlanReview>();
		this.#stand(
			entries.filter((entry) => entry.kind === 'turn'),
			reviews,
		);
		for (const entry of entries) if (entry.kind === 'separator') this.#stand(entry.turns, reviews);
		const placed = (turn: ConversationTurn): ConversationTurn =>
			turn.items.some((item) => reviews.has(item))
				? { ...turn, items: turn.items.map((item) => this.#shown(item, reviews)) }
				: turn;
		return entries.map((entry) => {
			if (entry.kind === 'turn') return placed(entry);
			return entry.turns.length === 0 ? entry : { ...entry, turns: entry.turns.map(placed) };
		});
	}

	/** The file's text after `change`; null where the text it changes is not at hand. */
	#textAfter(change: FileChange): string | null {
		if (change.kind === 'write') return change.whole;
		const text = this.#texts.get(change.path);
		if (change.kind === 'edit') {
			return text === undefined || text === null ? null : editedText(text, change.edits);
		}
		// A document no call wrote yet is not there, as its folder is the conversation's own.
		if (text === undefined) return change.content;
		if (text === null) return null;
		return `${text}${text === '' || text.endsWith('\n') ? '' : '\n'}${change.content}`;
	}

	/**
	 * Puts into `reviews` where the person stands on each plan of `turns`. Of a file that one turn wrote
	 * more than once only the last is a plan, as the Agent was still at it with the others.
	 */
	#stand(turns: readonly ConversationTurn[], reviews: Map<ConversationItem, PlanReview>): void {
		/** The step of each file's last plan. */
		const last = new Map<string, ConversationItem>();
		const answered = (decisions: readonly PlanDecision[]): void => {
			for (const [path, step] of last) {
				const decision = decisions.find(({ name }) => name === fileName(path));
				if (decision !== undefined) {
					reviews.set(step, decision.approved ? 'approved' : 'rejected');
				} else if (reviews.get(step) === 'awaiting') reviews.set(step, null);
			}
		};
		for (const { items, prompt } of turns) {
			const decisions = items.flatMap((item) => this.#decisions.get(item) ?? []);
			if (prompt !== null || decisions.length > 0) answered(decisions);
			let written = new Set<string>();
			for (const item of items) {
				if (item.kind === 'user-message') {
					answered([]);
					written = new Set();
					continue;
				}
				const plan = this.#plans.get(item);
				if (plan === undefined) continue;
				const { document, path, text } = plan;
				const before = last.get(path);
				if (before !== undefined) {
					const review = reviews.get(before) ?? null;
					if (written.has(path)) reviews.delete(before);
					else if (review === null || review === 'awaiting') reviews.set(before, 'superseded');
				}
				if (text === null) {
					// The call shows as its step, and what the file held before is no longer up for review.
					last.delete(path);
					written.delete(path);
					continue;
				}
				last.set(path, item);
				written.add(path);
				reviews.set(item, document === 'asks' ? 'awaiting' : null);
			}
		}
	}

	#shown(
		item: ConversationItem,
		reviews: ReadonlyMap<ConversationItem, PlanReview>,
	): ConversationItem {
		const plan = this.#plans.get(item);
		const review = reviews.get(item);
		if (plan === undefined || review === undefined) return item;
		const { document, path, text } = plan;
		if (text === null) return item;
		if (plan.shown === null || plan.shown.review !== review) {
			plan.shown = {
				asked: document === 'asks',
				id: item.id,
				kind: 'plan',
				name: fileName(path),
				path,
				review,
				text,
				time: item.time,
			};
		}
		return plan.shown;
	}
}
