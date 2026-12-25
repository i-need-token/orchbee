import type {
	ApprovalOption,
	ConversationApprovalSubject,
	ConversationItem,
	ConversationQuestion,
	ConversationQuestionAnswer,
	ConversationQuestionOption,
	ConversationRequestOrigin,
	ConversationRequestOutcome,
	ConversationRequestRecord,
	ConversationToolStep,
} from '../agent-conversation-model';
import type { DraftToolStep, DraftTurn } from './ConversationAssembler';
import { mayGoOn } from './transcript-reader';

/** Who asked, for a request a conversation's own record holds. */
export const OWN_AGENT: ConversationRequestOrigin = { kind: 'main' };

/** What a call's result says became of the questions it asked. */
export interface QuestionsSettled {
	readonly outcome: ConversationRequestOutcome;
	readonly answers: readonly ConversationQuestionAnswer[];
	/** What the person said to the Agent instead of answering, where they said something. */
	readonly note: string | null;
}

/**
 * Questions the Agent put to the person through a call, which show as the record of what became of
 * them once the turn is settled.
 */
export interface QuestionCall {
	readonly step: DraftToolStep;
	readonly questions: readonly ConversationQuestion[];
	/** Whether the Agent stopped until they were answered. */
	readonly blocking: boolean;
	/**
	 * What became of them as the call's result says; null until a result says, and `failed` where the
	 * call failed before anyone was asked.
	 */
	settled: QuestionsSettled | 'failed' | null;
}

const VOID: QuestionsSettled = { answers: [], note: null, outcome: 'void' };

/** Options a record names by their labels alone, each known by its place. */
export function labelledOptions(labels: readonly string[]): ConversationQuestionOption[] {
	return labels.map((label, index) => ({
		description: null,
		id: String(index),
		label,
		preview: null,
		recommended: false,
	}));
}

/**
 * The person's answer to a question as the Agent's record words it: the option whose label it is,
 * the options whose labels it joins with commas where the question takes several, or else their own
 * words.
 */
export function recordedAnswer(
	question: ConversationQuestion,
	text: string,
	note: string | null,
): ConversationQuestionAnswer {
	const idOf = (label: string): string[] => {
		const option = question.options.find((candidate) => candidate.label === label);
		return option === undefined ? [] : [option.id];
	};
	const one = idOf(text);
	if (one.length > 0) return { note, optionIds: one, other: null, questionId: question.id };
	if (question.multiple) {
		const labels = text.split(', ');
		const ids = labels.flatMap(idOf);
		if (labels.length > 1 && ids.length === labels.length) {
			return { note, optionIds: ids, other: null, questionId: question.id };
		}
	}
	return { note, optionIds: [], other: text, questionId: question.id };
}

/** What a step that waited for the person's approval asked to do, as its record names it. */
export function approvalSubject(step: ConversationToolStep): ConversationApprovalSubject {
	if (step.command !== null) return { command: step.command.commandLine, kind: 'command' };
	const change = step.changes[0];
	if (change === undefined) return { kind: 'tool', name: step.toolName, server: step.server };
	if (change.movedTo !== null) {
		return { destination: change.movedTo, kind: 'move', path: change.path };
	}
	if (change.change === 'created') return { kind: 'create', path: change.path };
	if (change.change === 'deleted') return { kind: 'delete', path: change.path };
	return { kind: 'edit', path: change.path };
}

/** An option a record names only by what it does, as the person chose it in the Agent's terminal. */
export function recordedOption(kind: ApprovalOption['kind']): ApprovalOption {
	return { danger: false, id: kind, kind, original: '', scope: null, writesAgentConfig: false };
}

/**
 * What takes the place of a call that asked questions: the record of what became of them, or while
 * they may still be answered the call with what does if its turn is over; null where it stays as it is.
 */
function inPlaceOf(call: QuestionCall, turn: DraftTurn): ConversationItem | null {
	const { settled, step } = call;
	if (settled === 'failed') return null;
	const { answers, note, outcome } = settled ?? VOID;
	const record: ConversationRequestRecord = {
		blocking: call.blocking,
		id: step.id,
		kind: 'request',
		origin: OWN_AGENT,
		outcome,
		request: { answers, kind: 'questions', note, questions: call.questions },
		time: step.time,
	};
	return settled === null && mayGoOn(turn) ? { ...step, asks: record } : record;
}

const NO_APPROVALS: ReadonlyMap<ConversationItem, ConversationRequestRecord> = new Map();

/**
 * Puts the requests of a settled turn in their places: a call that asked questions becomes the record
 * of what became of them, void where the turn ended without a result, and the person's answer to an
 * approval follows the step it let through or stopped. A call that failed before anyone was asked
 * stays the step it is, as does one still waiting in a turn under way.
 */
export function placeRequests(
	turn: DraftTurn,
	questions: ReadonlyMap<ConversationItem, QuestionCall>,
	approvals: ReadonlyMap<ConversationItem, ConversationRequestRecord> = NO_APPROVALS,
): void {
	if (questions.size === 0 && approvals.size === 0) return;
	let placed: ConversationItem[] | null = null;
	turn.items.forEach((item, index) => {
		const call = questions.get(item);
		const record = call === undefined ? null : inPlaceOf(call, turn);
		const approval = approvals.get(item);
		if (record === null && approval === undefined) {
			placed?.push(item);
			return;
		}
		placed ??= turn.items.slice(0, index);
		placed.push(record ?? item);
		if (approval !== undefined) placed.push(approval);
	});
	if (placed !== null) turn.items = placed;
}
