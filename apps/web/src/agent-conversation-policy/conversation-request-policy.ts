import type {
	AgentConversation,
	ConversationApprovalSubject,
	ConversationAskedQuestions,
	ConversationItem,
	ConversationPlan,
	ConversationPlanEntry,
	ConversationRequestRecord,
	PendingRequest,
	PlanProgress,
} from '../agent-conversation-model';
import type { StepPresentation } from './conversation-rows';

/**
 * Whether an item stays in sight outside the fold of its turn's process: questions and what the
 * person answered, a plan and where they stand on it, and what they wrote back to an approval. An
 * approval that only let a step through folds with the step.
 */
export function staysOutsideFold(
	item: ConversationItem,
): item is ConversationAskedQuestions | ConversationPlan | ConversationRequestRecord {
	if (item.kind === 'asked' || item.kind === 'plan') return true;
	if (item.kind !== 'request') return false;
	return item.request.kind !== 'approval' || item.request.note !== null;
}

/**
 * Whether an approval says no more than the step it let through: one of the main Agent's allowed this
 * once, or settled outside the conversation, with no words of the person's. What was allowed for
 * longer is told, for the steps that are not asked about after it.
 */
function toldByItsStep({ origin, outcome, request }: ConversationRequestRecord): boolean {
	if (request.kind !== 'approval' || request.note !== null || origin.kind !== 'main') return false;
	return (
		outcome === 'elsewhere' || (outcome === 'answered' && request.option?.kind === 'allow-once')
	);
}

/** A turn's items without the approvals that the step right before them tells by itself. */
export function withoutToldApprovals(
	items: readonly ConversationItem[],
): readonly ConversationItem[] {
	return items.filter(
		(item, index) =>
			item.kind !== 'request' || items[index - 1]?.kind !== 'tool' || !toldByItsStep(item),
	);
}

/** What a step that waits for the person's approval would do, as the request names it. */
export function awaitingSubject(presentation: StepPresentation): ConversationApprovalSubject {
	const subject = presentation.subject ?? presentation.tool;
	if (presentation.kind === 'run' || presentation.kind === 'background') {
		return { command: subject, kind: 'command' };
	}
	if (presentation.kind === 'read' && presentation.subject !== null) {
		return { kind: 'access', path: presentation.fullSubject ?? subject, reads: true };
	}
	if (presentation.kind !== 'change') {
		return { kind: 'tool', name: presentation.tool, server: presentation.server };
	}
	if (presentation.movedTo !== null) {
		return { destination: presentation.movedTo, kind: 'move', path: subject };
	}
	if (presentation.change === 'created') return { kind: 'create', path: subject };
	if (presentation.change === 'deleted') return { kind: 'delete', path: subject };
	return { kind: 'edit', path: subject };
}

/**
 * What a step the person declined was to do, as its request named it; null for any other step, and
 * for one of a kind that no request has words for.
 */
export function declinedSubject(
	presentation: StepPresentation,
): ConversationApprovalSubject | null {
	const { kind, outcome, subject } = presentation;
	if (outcome.kind !== 'declined') return null;
	const asked =
		kind === 'run' ||
		kind === 'background' ||
		kind === 'change' ||
		kind === 'tool' ||
		(kind === 'read' && subject !== null);
	return asked ? awaitingSubject(presentation) : null;
}

/**
 * What a step was to do whose record ends before its result, where its own words would say that it
 * did it: it may still have waited for the person. Null for any other step, and for a command that
 * the Agent's description names.
 */
export function triedSubject(presentation: StepPresentation): ConversationApprovalSubject | null {
	const { description, files, kind, outcome } = presentation;
	if (outcome.kind !== 'unknown') return null;
	const claimed =
		kind === 'change'
			? files <= 1
			: (kind === 'run' || kind === 'background') && description === null;
	return claimed ? awaitingSubject(presentation) : null;
}

/** What a conversation waits on the person for, as the activity line and the subagents' cards say. */
export interface ConversationWaits {
	/** When the oldest request that stopped an Agent came; null while none waits. */
	readonly since: number | null;
	/** The first request each subagent waits on, by the step that started the subagent. */
	readonly subagents: ReadonlyMap<string, PendingRequest>;
}

/** What the requests waiting for the person keep the conversation waiting on, and since when. */
export function conversationWaits(pending: readonly PendingRequest[]): ConversationWaits {
	let since: number | null = null;
	const subagents = new Map<string, PendingRequest>();
	for (const request of pending) {
		if (request.blocking) {
			since = since === null ? request.createdAt : Math.min(since, request.createdAt);
		}
		const { origin } = request;
		if (origin.kind === 'subagent' && origin.stepId !== null && !subagents.has(origin.stepId)) {
			subagents.set(origin.stepId, request);
		}
	}
	return { since, subagents };
}

/** Whether a record's line opens to more: the questions and answers, or what the person wrote. */
export function recordOpens(record: ConversationRequestRecord): boolean {
	return record.request.kind === 'questions' || record.request.note !== null;
}

function isPlanUpdate(item: ConversationItem): boolean {
	return item.kind === 'tool' && item.action === 'plan' && item.plan !== null;
}

/**
 * A turn's items without the plan updates that another update followed before anything else did,
 * thinking aside: of updates in a row, only the last shows, which holds where the plan stands.
 */
export function withoutReplacedPlanUpdates(
	items: readonly ConversationItem[],
): readonly ConversationItem[] {
	const replaced = new Set<ConversationItem>();
	let previous: ConversationItem | null = null;
	for (const item of items) {
		if (item.kind === 'thinking') continue;
		if (!isPlanUpdate(item)) {
			previous = null;
			continue;
		}
		if (previous !== null) replaced.add(previous);
		previous = item;
	}
	return replaced.size === 0 ? items : items.filter((item) => !replaced.has(item));
}

/**
 * The option focus lands on first in a request's card, or on a question of it: the one the cursor
 * is on in the Agent's terminal, so that Enter does what it would do there, otherwise the first.
 */
export function landingOption(request: PendingRequest, question = 0): string | null {
	const ids =
		request.kind === 'question'
			? (request.questions.questions[question]?.options ?? []).map((option) => option.id)
			: (request.kind === 'approval' ? request.approval.options : request.review.options).map(
					(option) => option.id,
				);
	if (request.cursor !== null && ids.includes(request.cursor)) return request.cursor;
	return ids[0] ?? null;
}

/** Where the Agent's plan stands, as one line sums it up. */
export interface PlanProgressSummary {
	readonly done: number;
	readonly total: number;
	/** The step under way, where one is. */
	readonly current: ConversationPlanEntry | null;
}

export function planProgressSummary(progress: PlanProgress): PlanProgressSummary {
	let done = 0;
	let current: ConversationPlanEntry | null = null;
	for (const item of progress.items) {
		if (item.status === 'completed') done += 1;
		if (item.status === 'in-progress' && current === null) current = item;
	}
	return { current, done, total: progress.items.length };
}

/**
 * The steps the Agent goes through in the turn under way, as it last said how each stands; null where
 * it keeps none in that turn, and once it is through with all of them.
 */
export function planUnderWay({ entries }: AgentConversation): PlanProgress | null {
	const last = entries.at(-1);
	if (last?.kind !== 'turn' || last.ending !== null) return null;
	for (let at = last.items.length - 1; at >= 0; at -= 1) {
		const item = last.items[at];
		if (item?.kind !== 'tool' || item.plan === null) continue;
		const goesOn = item.plan.some(({ status }) => status === 'in-progress' || status === 'pending');
		return goesOn ? { items: item.plan } : null;
	}
	return null;
}

/** Part of a text as a card shows it: as written, or a character no one could see, by its code. */
export type MarkedTextPart =
	| { readonly kind: 'text'; readonly text: string }
	| { readonly kind: 'invisible'; readonly code: string };

/**
 * Whether a character shows nothing, or looks like another, where what runs must be read exactly:
 * control characters other than tab and line feed, spaces other than the plain one, zero-width
 * characters and joiners, direction controls, and tag characters.
 */
function invisible(code: number): boolean {
	return (
		(code <= 0x1f && code !== 0x09 && code !== 0x0a) ||
		(code >= 0x7f && code <= 0xa0) ||
		code === 0xad ||
		code === 0x34f ||
		code === 0x61c ||
		code === 0x115f ||
		code === 0x1160 ||
		code === 0x17b4 ||
		code === 0x17b5 ||
		code === 0x180e ||
		(code >= 0x2000 && code <= 0x200f) ||
		(code >= 0x2028 && code <= 0x202f) ||
		(code >= 0x205f && code <= 0x206f) ||
		code === 0x3000 ||
		code === 0x3164 ||
		code === 0xfeff ||
		code === 0xffa0 ||
		(code >= 0xfff9 && code <= 0xfffb) ||
		(code >= 0xe0000 && code <= 0xe007f)
	);
}

/** A text with each character no one could see marked by its code, so that it reads exactly. */
export function markedInvisibles(text: string): readonly MarkedTextPart[] {
	const parts: MarkedTextPart[] = [];
	let start = 0;
	let index = 0;
	for (const character of text) {
		const code = character.codePointAt(0) ?? 0;
		if (invisible(code)) {
			if (index > start) parts.push({ kind: 'text', text: text.slice(start, index) });
			parts.push({
				code: `U+${code.toString(16).toUpperCase().padStart(4, '0')}`,
				kind: 'invisible',
			});
			start = index + character.length;
		}
		index += character.length;
	}
	if (start < text.length) parts.push({ kind: 'text', text: text.slice(start) });
	return parts;
}

function folderPath(path: string): string {
	const slashed = path.replaceAll('\\', '/').replace(/\/+$/u, '');
	return /^[a-z]:/iu.test(slashed) ? slashed.toLowerCase() : slashed;
}

/**
 * Whether a path lies outside the folder the Agent works in, which a request to write there says;
 * false where the conversation names no folder or the path is relative to it.
 */
export function outsideFolder(path: string, folder: string | null): boolean {
	if (folder === null) return false;
	const file = folderPath(path);
	if (!file.startsWith('/') && !/^[a-z]:/iu.test(file)) return false;
	const root = folderPath(folder);
	return file !== root && !file.startsWith(`${root}/`);
}
