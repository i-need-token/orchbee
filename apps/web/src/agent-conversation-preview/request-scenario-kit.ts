import type {
	AgentConversationSource,
	ApprovalOption,
	ConversationApproval,
	ConversationAssistantMessage,
	ConversationEntry,
	ConversationItem,
	ConversationQuestion,
	ConversationQuestionOption,
	ConversationRequestOutcome,
	ConversationRequestRecord,
	ConversationQuestionSet,
	ConversationToolStep,
	PendingApproval,
	PendingPlanReview,
	PendingQuestions,
	PendingRequest,
	RecordedRequest,
} from '../agent-conversation-model';
import type {
	ConversationActionResult,
	ConversationActions,
	ConversationSnapshot,
	PendingAnswer,
} from '../agent-conversation-view';
import type { ScenarioStage } from './preview-scenario';
import { DONE } from './scenario-builders';

/** How long the made-up Agent takes to confirm an answer. */
const CONFIRM_MS = 600;

/** What the made-up Agent says to an answer for a request it no longer asks. */
const GONE: ConversationActionResult = { kind: 'failed', reason: null };

/** A step of the made-up Agent's, with nothing beyond what `step` sets. */
export function scenarioStep(
	step: Pick<ConversationToolStep, 'action' | 'id' | 'status' | 'subject' | 'toolName'> &
		Partial<ConversationToolStep>,
): ConversationToolStep {
	return {
		backgroundId: null,
		changes: [],
		command: null,
		durationMs: null,
		failure: null,
		images: [],
		input: null,
		matches: null,
		message: null,
		output: null,
		outputCut: null,
		plan: null,
		readRange: null,
		schedule: null,
		scope: null,
		server: null,
		sources: [],
		subagent: null,
		target: null,
		time: null,
		...step,
		kind: 'tool',
	};
}

/** A remark the made-up Agent makes on its way, Markdown. */
export function scenarioRemark(
	id: string,
	time: number,
	text: string,
): ConversationAssistantMessage {
	return {
		id,
		kind: 'assistant-message',
		role: 'commentary',
		text: { kind: 'inline', text },
		time,
		writing: false,
	};
}

/** A command step of the made-up Agent's, which waits for the person to allow it unless `status` says otherwise. */
export function commandStep(
	id: string,
	time: number,
	command: string,
	status: ConversationToolStep['status'] = 'awaiting-approval',
): ConversationToolStep {
	return scenarioStep({
		action: 'run',
		command: {
			commandLine: command,
			description: null,
			exitCode: null,
			exitNote: null,
			stdin: [],
			workingDirectory: null,
		},
		id,
		status,
		subject: command,
		time,
		toolName: 'Bash',
	});
}

/** An option the made-up Agent offers, in its own words, which does not write to its settings. */
export function scenarioOption(
	id: string,
	kind: ApprovalOption['kind'],
	original: string,
	more: Partial<Pick<ApprovalOption, 'danger' | 'scope' | 'writesAgentConfig'>> = {},
): ApprovalOption {
	return { danger: false, id, kind, original, scope: null, writesAgentConfig: false, ...more };
}

/** A question of the made-up Agent's, which takes one of its options and nothing else. */
export function scenarioQuestion(
	question: Pick<ConversationQuestion, 'id' | 'title'> & Partial<ConversationQuestion>,
): ConversationQuestion {
	return {
		allowsNote: false,
		allowsOther: false,
		header: null,
		multiple: false,
		options: [],
		...question,
	};
}

/** An option of a question, with a description where `description` is not null. */
export function questionOption(
	id: string,
	label: string,
	description: string | null = null,
	more: Partial<Pick<ConversationQuestionOption, 'preview' | 'recommended'>> = {},
): ConversationQuestionOption {
	return { description, id, label, preview: null, recommended: false, ...more };
}

/** Where a request of the made-up Agent's stands, beside what it asks. */
type RequestState = Partial<
	Pick<PendingRequest, 'blocking' | 'createdAt' | 'cursor' | 'expiresAt' | 'origin'>
>;

function requestBase(state: RequestState): Omit<PendingRequest, 'kind'> {
	return {
		blocking: true,
		createdAt: 0,
		cursor: null,
		expiresAt: null,
		id: '',
		origin: { kind: 'main' },
		state: 'open',
		...state,
	};
}

/** An approval the made-up Agent waits for, of the main Agent's unless `state` says otherwise. */
export function approvalRequest(
	id: string,
	approval: Pick<ConversationApproval, 'options' | 'subject'> & Partial<ConversationApproval>,
	state: RequestState = {},
): PendingApproval {
	return {
		...requestBase(state),
		approval: {
			changes: [],
			editable: false,
			explanation: null,
			input: null,
			sandboxNote: null,
			stepId: null,
			workingDirectory: null,
			...approval,
		},
		id,
		kind: 'approval',
	};
}

/** Questions the made-up Agent asks, which it waits for unless `state` says otherwise. */
export function questionsRequest(
	id: string,
	questions: Pick<ConversationQuestionSet, 'questions'> & Partial<ConversationQuestionSet>,
	state: RequestState = {},
): PendingQuestions {
	return {
		...requestBase(state),
		id,
		kind: 'question',
		questions: { allowsPartial: false, dismiss: null, position: null, ...questions },
	};
}

/** A plan the made-up Agent waits for the person to review, the plan card `planItemId`'s. */
export function planReviewRequest(
	id: string,
	planItemId: string,
	options: readonly ApprovalOption[],
	state: RequestState = {},
	name: string | null = null,
): PendingPlanReview {
	return { ...requestBase(state), id, kind: 'plan-review', review: { name, options, planItemId } };
}

/** The made-up conversation with what the Agent writes in `source`'s place. */
export function bySource<Snapshot extends ConversationSnapshot>(
	snapshot: Snapshot,
	source: AgentConversationSource,
): Snapshot {
	return { ...snapshot, conversation: { ...snapshot.conversation, source } };
}

/** What a request asked, as its record keeps it, with what the person chose or answered. */
function recordedOf(request: PendingRequest, answer: PendingAnswer | null): RecordedRequest {
	if (request.kind === 'question') {
		return {
			answers: answer?.answers ?? [],
			kind: 'questions',
			note: null,
			questions: request.questions.questions,
		};
	}
	const options = request.kind === 'approval' ? request.approval.options : request.review.options;
	const option = options.find(({ id }) => id === answer?.optionId) ?? null;
	const note = answer?.note ?? null;
	if (request.kind === 'plan-review') {
		const { name, planItemId } = request.review;
		return { kind: 'plan-review', name, note, option, planItemId };
	}
	return { kind: 'approval', note, option, subject: request.approval.subject };
}

/** The record a request leaves once it ended in `outcome`. */
export function recordOf(
	request: PendingRequest,
	answer: PendingAnswer | null,
	outcome: ConversationRequestOutcome,
	time: number,
): ConversationRequestRecord {
	return {
		blocking: request.blocking,
		id: `${request.id}:record`,
		kind: 'request',
		origin: request.origin,
		outcome,
		request: recordedOf(request, answer),
		time,
	};
}

/** Changes the conversation's last turn with `change`. */
export function inLastTurn(
	snapshot: ConversationSnapshot,
	change: (items: readonly ConversationItem[]) => readonly ConversationItem[],
): ConversationSnapshot {
	const { entries } = snapshot.conversation;
	let at = entries.length - 1;
	while (at >= 0 && entries[at]?.kind !== 'turn') at -= 1;
	const last = entries[at];
	if (last?.kind !== 'turn') return snapshot;
	const changed: ConversationEntry = { ...last, items: change(last.items) };
	return {
		...snapshot,
		conversation: {
			...snapshot.conversation,
			entries: entries.map((entry, index) => (index === at ? changed : entry)),
		},
	};
}

/** The items with `record` after the step it settles, where it settles one, otherwise at the end. */
function withRecord(
	items: readonly ConversationItem[],
	record: ConversationRequestRecord,
	stepId: string | null,
	status: ConversationToolStep['status'] | null,
): readonly ConversationItem[] {
	const at = stepId === null ? -1 : items.findIndex((item) => item.id === stepId);
	if (at < 0) return [...items, record];
	const step = items[at];
	const ended = step?.kind === 'tool' && status !== null ? { ...step, status } : step;
	if (ended === undefined) return [...items, record];
	return [...items.slice(0, at), ended, record, ...items.slice(at + 1)];
}

/** How the step an approval waited for stands once it ended in `outcome` with `option` chosen. */
function settledStatus(
	outcome: ConversationRequestOutcome,
	option: ApprovalOption | null,
): ConversationToolStep['status'] {
	if (outcome === 'void') return 'interrupted';
	if (outcome === 'timed-out') return 'cancelled';
	if (option?.kind === 'reject' || option?.kind === 'reject-with-feedback') return 'denied';
	return 'succeeded';
}

/**
 * The conversation once `request` ended in `outcome`: the request leaves what the Agent asks and
 * leaves its record in the last turn, after the step it waited for, which stands as the outcome
 * leaves it; a reviewed plan's card says where the person stands on it.
 */
export function settled(
	snapshot: ConversationSnapshot,
	request: PendingRequest,
	answer: PendingAnswer | null,
	outcome: ConversationRequestOutcome,
	time: number,
): ConversationSnapshot {
	const record = recordOf(request, answer, outcome, time);
	const rest = snapshot.pending.filter(({ id }) => id !== request.id);
	let stepId: string | null = null;
	let status: ConversationToolStep['status'] | null = null;
	if (request.kind === 'approval') {
		stepId = request.approval.stepId;
		status = settledStatus(
			outcome,
			record.request.kind === 'approval' ? record.request.option : null,
		);
	}
	let next = inLastTurn({ ...snapshot, pending: rest }, (items) =>
		withRecord(items, record, stepId, status),
	);
	if (request.kind === 'plan-review' && record.request.kind === 'plan-review') {
		const { option } = record.request;
		const approved = option !== null && option.kind.startsWith('allow');
		const planId = request.review.planItemId;
		next = inLastTurn(next, (items) =>
			items.map((item) =>
				item.kind === 'plan' && item.id === planId
					? { ...item, review: approved ? 'approved' : 'rejected' }
					: item,
			),
		);
	}
	if (!request.blocking || next.activity === null) return next;
	const waits = rest.some((pending) => pending.blocking);
	return {
		...next,
		activity: { ...next.activity, state: waits ? 'waiting' : 'working' },
	};
}

/**
 * Answers the made-up Agent takes: the request turns to "submitting", and once it confirms, leaves
 * its record as `settled` does. An answer for a request it no longer asks fails. `after` runs once
 * an answer was taken, as when the Agent then asks the next thing.
 */
export function answeringActions(
	stage: ScenarioStage,
	after: (request: PendingRequest, answer: PendingAnswer | null) => void = () => undefined,
): Pick<ConversationActions, 'answer' | 'dismiss'> {
	const take = async (
		requestId: string,
		answer: PendingAnswer | null,
	): Promise<ConversationActionResult> => {
		const request = stage.current().pending.find(({ id }) => id === requestId);
		if (request === undefined) return GONE;
		stage.update((snapshot) => ({
			...snapshot,
			pending: snapshot.pending.map((pending) =>
				pending.id === requestId ? { ...pending, state: 'submitting' } : pending,
			),
		}));
		const result = await stage.reply(CONFIRM_MS, DONE);
		if (!stage.current().pending.some(({ id }) => id === requestId)) return GONE;
		stage.update((snapshot) =>
			settled(snapshot, request, answer, answer === null ? 'dismissed' : 'answered', stage.now()),
		);
		after(request, answer);
		return result;
	};
	return {
		answer: (answer) => take(answer.requestId, answer),
		dismiss: (requestId) => take(requestId, null),
	};
}
