import type {
	AgentConversation,
	AgentConversationSource,
	ConversationActivity,
	ConversationCapabilities,
	ConversationControl,
} from '../../../../../../../../../../agent-conversation-model';
import type {
	ConversationSnapshot,
	ConversationStart,
} from '../../../../../../../../../../agent-conversation-view';
import type { WorkbenchAgentStartView } from '../../../../../../../../../model/WorkbenchAgentStarts';

/** A new conversation takes one first message of plain text, and nothing more while its Agent starts. */
const CAPABILITIES: ConversationCapabilities = {
	answersAfterTurn: false,
	attachesFiles: false,
	attachesImages: false,
	attachmentBytes: null,
	busySendModes: [],
	commands: false,
	mentions: false,
	messagesSubagents: false,
	readsPaths: false,
	sendsCommands: false,
	sideQuestions: false,
};
const NONE: readonly never[] = [];

interface StartPage {
	/** The Agents the conversation can start, its own among them. */
	readonly agents: readonly AgentConversationSource[];
	readonly controls: readonly ConversationControl[];
	/** Tells this page's conversation from any other. */
	readonly id: string;
	/**
	 * What the line under the first message says where the Agent's conversation takes longer than it
	 * usually does to show the message the Agent took.
	 */
	readonly late: string;
	readonly source: AgentConversationSource;
	readonly start: WorkbenchAgentStartView;
	readonly workspaceFolder: string;
}

/**
 * What the page of a new conversation shows: nothing yet, with the Agent, its folder and its choices
 * by the input box; then the person's first message at once while its Agent starts, as the line under
 * it says, with what the Agent asks and shows meanwhile as cards; then, once the Agent took the
 * message, the Agent at work on it, until its conversation takes over.
 */
export function startSnapshot({
	agents,
	controls,
	id,
	late,
	source,
	start,
	workspaceFolder,
}: StartPage): ConversationSnapshot {
	const { first } = start;
	let progress: ConversationStart['progress'] = start.starting ? 'starting' : null;
	let entries: AgentConversation['entries'] = NONE;
	let activity: ConversationActivity | null = null;
	if (first !== null) {
		const { sentAt, text } = first.message;
		progress = first.step;
		if (first.step === 'taken') {
			activity = {
				compactingSince: null,
				label: first.late ? late : null,
				retry: null,
				state: 'working',
				stopping: false,
				turnStartedAt: first.takenAt,
			};
		}
		entries = [
			{
				continued: false,
				durationMs: null,
				ending: null,
				id: 'first',
				items: NONE,
				kind: 'turn',
				prompt: {
					files: NONE,
					id: 'first:prompt',
					images: NONE,
					kind: 'user-message',
					output: null,
					parts: NONE,
					// It shows as sent while the line under it says how the start goes.
					sending: null,
					text: { kind: 'inline', text },
					time: sentAt,
					via: 'typed',
				},
				startedAt: sentAt,
				unrecognized: NONE,
			},
		];
	}
	return {
		activity,
		agentPage: start.agentPage,
		agentScreenUnread: start.unread,
		autoAllow: null,
		background: NONE,
		capabilities: CAPABILITIES,
		controls,
		conversation: {
			background: NONE,
			entries,
			id,
			parent: null,
			pullRequest: null,
			source,
			title: null,
			truncatedStart: false,
			workspace: workspaceFolder,
		},
		pending: start.pending,
		placeholderHeight: null,
		plan: null,
		queue: NONE,
		start: {
			agent: source,
			agents,
			folder: 'workspace',
			lastShown: start.rows,
			progress,
			workspaceFolder,
			worktrees: false,
		},
		usage: null,
	};
}
