import type {
	AgentConversation,
	ConversationErrorCause,
	ConversationNoticeTopic,
	ConversationPlan,
	ConversationRequestRecord,
	ConversationSeparator,
	ConversationSubagentState,
	ConversationTurn,
} from '../agent-conversation-model';
import {
	CONVERSATION_LIMITS,
	EVERYTHING_OPEN,
	placeOf,
	textAtHand,
	turnRows,
} from './conversation-display-policy';
import type { ConversationPlace, ConversationRow, StepKind, StepRow } from './conversation-rows';

/**
 * Every form of every component the view shows, by component in the order of the coverage table,
 * which the coverage panel counts and shows an example of.
 */
export const CONVERSATION_FORMS = [
	'message-long',
	'message-images',
	'message-files',
	'message-pasted',
	'message-command',
	'message-shell',
	'message-mid-turn',
	'message-task',
	'trigger-background',
	'trigger-subagent',
	'trigger-schedule',
	'trigger-message',
	'trigger-other',
	'text-note',
	'text-long-answer',
	'thinking-words',
	'thinking-heading',
	'thinking-only',
	'step-read',
	'step-read-part',
	'step-read-cut',
	'step-image',
	'step-list',
	'step-search',
	'step-search-scope',
	'step-find',
	'step-run',
	'step-multiline-command',
	'step-background',
	'step-change',
	'step-created',
	'step-deleted',
	'step-moved',
	'step-many-files',
	'step-web-search',
	'step-web-open',
	'step-tool',
	'step-mcp',
	'step-skill',
	'step-message',
	'step-follow-up',
	'step-wait',
	'step-stop',
	'step-monitor',
	'step-schedule',
	'step-generate',
	'step-plan',
	'step-group',
	'status-exit-code',
	'status-exit-explained',
	'status-failed',
	'status-failed-reason',
	'status-page-failed',
	'status-timed-out',
	'status-blocked',
	'status-declined',
	'status-interrupted',
	'status-background',
	'status-unknown',
	'details-no-output',
	'details-output-cut',
	'details-output-file',
	'details-stdin',
	'details-images',
	'details-sources',
	'subagent-starting',
	'subagent-running',
	'subagent-waiting',
	'subagent-finished',
	'subagent-failed',
	'subagent-stopped',
	'subagent-idle',
	'subagent-unknown',
	'subagent-background',
	'subagent-model',
	'subagent-type',
	'subagent-group',
	'subagent-conversation',
	'fold-interrupted',
	'fold-failed',
	'fold-truncated',
	'fold-no-answer',
	'fold-longer',
	'changes-many',
	'divider-compaction',
	'divider-fork',
	'divider-rewind',
	'divider-settings',
	'notice-auto-allow-stopped',
	'notice-recap',
	'notice-restarted',
	'notice-command',
	'notice-hook',
	'notice-subagents-stopped',
	'notice-goal',
	'notice-schedule',
	'notice-message',
	'notice-task',
	'notice-system',
	'error-usage-limit',
	'error-server',
	'error-network',
	'error-sign-in',
	'error-account',
	'error-too-long',
	'error-cut-off',
	'error-refused',
	'error-other',
	'error-recovered',
	'plan-unreviewed',
	'plan-awaiting',
	'plan-reviewed',
	'plan-file',
	'plan-record',
	'question-asked',
	'question-answered',
	'question-own-words',
	'question-note',
	'question-unanswered',
	'question-said',
	'question-elsewhere',
	'question-ended',
	'approval-allowed',
	'approval-longer',
	'approval-declined',
	'approval-feedback',
	'approval-chose',
	'approval-elsewhere',
	'approval-ended',
	'unrecognized',
] as const;

export type ConversationForm = (typeof CONVERSATION_FORMS)[number];

/** How often one form shows in a conversation, and where one example of it is. */
export interface ConversationFormCount {
	readonly form: ConversationForm;
	readonly count: number;
	/** Where some of them are, each in a turn of its own, in the conversation's order. */
	readonly examples: readonly ConversationPlace[];
}

/** At most this many examples of a form are kept, enough to look at a few in different turns. */
const EXAMPLES = 5;

const STEP_FORMS: Readonly<Record<StepKind, ConversationForm | null>> = {
	// Questions count by what became of them, and only a call still waiting or failed is a step.
	ask: 'step-tool',
	background: 'step-background',
	change: 'step-change',
	find: 'step-find',
	generate: 'step-generate',
	image: 'step-image',
	list: 'step-list',
	message: 'step-message',
	monitor: 'step-monitor',
	plan: 'step-plan',
	read: 'step-read',
	run: 'step-run',
	schedule: 'step-schedule',
	search: 'step-search',
	skill: 'step-skill',
	stop: 'step-stop',
	// A subagent shows as a card, which counts as one.
	subagent: null,
	tool: 'step-tool',
	wait: 'step-wait',
	'web-open': 'step-web-open',
	'web-search': 'step-web-search',
};

const SUBAGENT_FORMS: Readonly<Record<ConversationSubagentState, ConversationForm>> = {
	failed: 'subagent-failed',
	finished: 'subagent-finished',
	idle: 'subagent-idle',
	running: 'subagent-running',
	starting: 'subagent-starting',
	stopped: 'subagent-stopped',
	unknown: 'subagent-unknown',
	waiting: 'subagent-waiting',
};

const NOTICE_FORMS: Readonly<Record<ConversationNoticeTopic, ConversationForm>> = {
	'auto-allow-stopped': 'notice-auto-allow-stopped',
	command: 'notice-command',
	goal: 'notice-goal',
	hook: 'notice-hook',
	message: 'notice-message',
	recap: 'notice-recap',
	restarted: 'notice-restarted',
	schedule: 'notice-schedule',
	'subagents-stopped': 'notice-subagents-stopped',
	system: 'notice-system',
	task: 'notice-task',
};

const SEPARATOR_FORMS: Readonly<Record<ConversationSeparator['separator'], ConversationForm>> = {
	compaction: 'divider-compaction',
	fork: 'divider-fork',
	rewind: 'divider-rewind',
	settings: 'divider-settings',
};

const ERROR_FORMS: Readonly<Record<ConversationErrorCause, ConversationForm>> = {
	account: 'error-account',
	'cut-off': 'error-cut-off',
	network: 'error-network',
	other: 'error-other',
	refused: 'error-refused',
	server: 'error-server',
	'sign-in': 'error-sign-in',
	'too-long': 'error-too-long',
	'usage-limit': 'error-usage-limit',
};

function lineCount(text: string): number {
	let count = 1;
	for (let found = text.indexOf('\n'); found >= 0; found = text.indexOf('\n', found + 1)) {
		if (found < text.length - 1) count += 1;
	}
	return count;
}

function stepForms({ presentation, step }: StepRow, add: (form: ConversationForm) => void): void {
	const kind = STEP_FORMS[presentation.kind];
	if (kind !== null) add(kind);
	if (step.action === 'mcp') add('step-mcp');
	if (presentation.readRange?.kind === 'lines') add('step-read-part');
	if (presentation.readRange?.kind === 'cut') add('step-read-cut');
	if (presentation.scope !== null) add('step-search-scope');
	if (presentation.commandLines > 1) add('step-multiline-command');
	if (presentation.change === 'created') add('step-created');
	if (presentation.change === 'deleted') add('step-deleted');
	if (presentation.movedTo !== null) add('step-moved');
	if (presentation.files > CONVERSATION_LIMITS.stepFilesOpen) add('step-many-files');
	if (presentation.followUp) add('step-follow-up');
	const { outcome } = presentation;
	switch (outcome.kind) {
		case 'exit-code':
			add('status-exit-code');
			break;
		case 'failed':
			add('status-failed');
			if (outcome.reason !== null) add('status-failed-reason');
			if (outcome.httpStatus !== null) add('status-page-failed');
			break;
		case 'timed-out':
			add('status-timed-out');
			break;
		case 'blocked':
			add('status-blocked');
			break;
		case 'declined':
			add('status-declined');
			break;
		case 'interrupted':
			add('status-interrupted');
			break;
		case 'background':
			add('status-background');
			break;
		case 'unknown':
			add('status-unknown');
			break;
		case 'done':
			if ((step.command?.exitCode ?? 0) !== 0) add('status-exit-explained');
			break;
	}
	const { command } = step;
	if (command !== null) {
		if (step.output === null) add('details-no-output');
		if (command.stdin.length > 0) add('details-stdin');
	}
	if (step.outputCut?.kind === 'agent') add('details-output-cut');
	if (step.outputCut?.kind === 'file') add('details-output-file');
	if (step.images.length > 0) add('details-images');
	if (step.sources.length > 0) add('details-sources');
}

function planForms(plan: ConversationPlan, add: (form: ConversationForm) => void): void {
	if (plan.review === null) add('plan-unreviewed');
	else add(plan.review === 'awaiting' ? 'plan-awaiting' : 'plan-reviewed');
	if (plan.path !== null) add('plan-file');
}

function requestForms(
	{ blocking, outcome, request }: ConversationRequestRecord,
	add: (form: ConversationForm) => void,
): void {
	if (request.kind === 'plan-review') {
		add('plan-record');
		return;
	}
	if (request.kind === 'questions') {
		// Questions the Agent waited on and the person left read as their saying something else.
		if (outcome === 'answered') add('question-answered');
		else if (outcome === 'dismissed') add(blocking ? 'question-said' : 'question-unanswered');
		else if (outcome === 'elsewhere' || outcome === 'orchbee') add('question-elsewhere');
		else add('question-ended');
		const { answers } = request;
		if (answers.some((answer) => answer.other !== null)) add('question-own-words');
		if (answers.some((answer) => answer.note !== null)) add('question-note');
		if (outcome === 'answered' && answers.length < request.questions.length) {
			add('question-unanswered');
		}
		return;
	}
	if (outcome === 'elsewhere' || outcome === 'orchbee') {
		add('approval-elsewhere');
		return;
	}
	if (outcome !== 'answered') {
		add('approval-ended');
		return;
	}
	const kind = request.option?.kind ?? 'allow-once';
	if (kind === 'other') add('approval-chose');
	else if (kind.startsWith('reject')) {
		add(request.note === null ? 'approval-declined' : 'approval-feedback');
	} else add(kind === 'allow-once' ? 'approval-allowed' : 'approval-longer');
}

/** The forms a row shows. */
function rowForms(row: ConversationRow, add: (form: ConversationForm) => void): void {
	switch (row.kind) {
		case 'message': {
			const { message } = row;
			if (row.task) {
				add('message-task');
				return;
			}
			if (lineCount(textAtHand(message.text)) > CONVERSATION_LIMITS.messageLines) {
				add('message-long');
			}
			if (message.images.length > 0) add('message-images');
			if (message.files.length > 0) add('message-files');
			if (message.parts.some((part) => part.kind === 'pasted')) add('message-pasted');
			if (message.via === 'command') add('message-command');
			if (message.via === 'shell') add('message-shell');
			if (row.midTurn) add('message-mid-turn');
			return;
		}
		case 'trigger': {
			const { notice, task } = row.trigger;
			if (task !== null && task.kind !== 'message')
				add(task.kind === 'background' ? 'trigger-background' : 'trigger-subagent');
			else if (notice.topic === 'schedule') add('trigger-schedule');
			else if (notice.topic === 'message') add('trigger-message');
			else add('trigger-other');
			return;
		}
		case 'text':
			if (row.role === 'note') add('text-note');
			if (row.piece?.start === 0) add('text-long-answer');
			return;
		case 'thought':
			add('thinking-only');
			return;
		case 'thinking':
			add(row.thinking.heading ? 'thinking-heading' : 'thinking-words');
			return;
		case 'step':
			stepForms(row, add);
			return;
		case 'group':
			add('step-group');
			return;
		case 'subagents':
			add('subagent-group');
			return;
		case 'subagent': {
			const { presentation, subagent } = row;
			add(SUBAGENT_FORMS[subagent.state]);
			if (subagent.background) add('subagent-background');
			if (subagent.model !== null || subagent.effort !== null) add('subagent-model');
			if (presentation.agentType !== null) add('subagent-type');
			if (subagent.conversation !== null) add('subagent-conversation');
			return;
		}
		case 'fold': {
			const { summary } = row;
			if (summary.ending === 'interrupted') add('fold-interrupted');
			if (summary.ending === 'failed') add('fold-failed');
			if (summary.ending === 'truncated') add('fold-truncated');
			if (summary.noAnswer) add('fold-no-answer');
			if (summary.longerExplanation !== null) add('fold-longer');
			return;
		}
		case 'changes':
			if (row.files.length > CONVERSATION_LIMITS.changedFiles) add('changes-many');
			return;
		case 'notice':
			add(NOTICE_FORMS[row.notice.topic]);
			return;
		case 'error':
			add(ERROR_FORMS[row.error.cause]);
			return;
		case 'retries':
			add('error-recovered');
			return;
		case 'unrecognized':
			add('unrecognized');
			return;
		case 'plan':
			planForms(row.plan, add);
			return;
		case 'asked':
			add('question-asked');
			return;
		case 'request':
			requestForms(row.record, add);
			return;
		case 'divider':
		case 'placeholder':
		case 'side-answer':
			return;
	}
}

/**
 * Which forms of the view's components a conversation shows, how often, and where an example of
 * each is: every turn's rows as the view builds them with everything open and the thinking shown.
 */
export function conversationForms(conversation: AgentConversation): ConversationFormCount[] {
	const found = new Map<
		ConversationForm,
		{ count: number; examples: ConversationPlace[]; scope: string }
	>();
	const count = (form: ConversationForm, scope: string, place: () => ConversationPlace): void => {
		const known = found.get(form);
		if (known === undefined) {
			found.set(form, { count: 1, examples: [place()], scope });
			return;
		}
		known.count += 1;
		if (known.examples.length < EXAMPLES && known.scope !== scope) {
			known.examples.push(place());
			known.scope = scope;
		}
	};
	const turns = conversation.entries.filter(
		(entry): entry is ConversationTurn => entry.kind === 'turn',
	);
	const subagent = conversation.parent !== null;
	for (const entry of conversation.entries) {
		if (entry.kind === 'separator') {
			const key = `sep:${entry.id}`;
			count(SEPARATOR_FORMS[entry.separator], key, () => ({ key, opens: [], scope: key }));
			continue;
		}
		const rows = turnRows({
			activity: null,
			disclosure: EVERYTHING_OPEN,
			handoff: subagent && entry === turns.at(-1),
			lastError: false,
			showInternalSteps: false,
			task: subagent && entry === turns[0],
			turn: entry,
			workspace: conversation.workspace,
		});
		rows.forEach((row, index) => {
			rowForms(row, (form) =>
				count(form, entry.id, () => {
					const place = placeOf(rows, index, entry.id);
					// What a step's details show needs the step open.
					return form.startsWith('details-')
						? { ...place, opens: [...place.opens, row.key] }
						: place;
				}),
			);
		});
	}
	return [...found].map(([form, { count: times, examples }]) => ({ count: times, examples, form }));
}
