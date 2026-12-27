import {
	shellCommandIn,
	type AgentConversation,
	type AgentConversationSource,
	type ConversationActivity,
	type ConversationCapabilities,
	type ConversationControl,
} from '../../../../../../../../../../agent-conversation-model';
import type {
	ConversationSnapshot,
	ConversationStart,
} from '../../../../../../../../../../agent-conversation-view';
import type { WorkbenchAgentStartView } from '../../../../../../../../../model/WorkbenchAgentStarts';

const NONE: readonly never[] = [];

interface StartPage {
	/** The Agents the conversation can start, its own among them. */
	readonly agents: readonly AgentConversationSource[];
	/** What the input box takes for the first message, as it takes any later one. */
	readonly capabilities: ConversationCapabilities;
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
 * message, the Agent at work on it, until its conversation takes over. What the person sends meanwhile
 * shows as the queue it goes into there.
 */
export function startSnapshot({
	agents,
	capabilities,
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
		const command = capabilities.shellCommands ? shellCommandIn(text) : null;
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
					outputBefore: 0,
					parts: NONE,
					planned: false,
					running: false,
					// It shows as sent while the line under it says how the start goes.
					sending: null,
					text: { kind: 'inline', text: command?.trim() ?? text },
					time: sentAt,
					via: command === null ? 'typed' : 'shell',
				},
				startedAt: sentAt,
				unrecognized: NONE,
			},
		];
	}
	return {
		activity,
		agentPage: start.agentPage,
		agentScreenUnread: start.unread ? 'screen' : null,
		autoAllow: null,
		background: NONE,
		capabilities,
		controls,
		conversation: {
			background: NONE,
			context: null,
			entries,
			id,
			lastStep: null,
			nextMessage: null,
			parent: null,
			pullRequest: null,
			source,
			title: null,
			truncatedStart: false,
			workspace: workspaceFolder,
		},
		handedBack: start.back,
		pending: start.pending,
		placeholderHeight: null,
		plan: null,
		queue: start.next.map((message) => ({
			attachments: NONE,
			canEdit: message.state === 'waits',
			canRemove: message.state === 'waits',
			canSendNow: false,
			delivery: 'after-turn',
			id: message.id,
			sending: null,
			text: message.text,
		})),
		start: {
			agent: source,
			agents,
			folder: 'workspace',
			lastShown: start.lastShown,
			progress,
			workspaceFolder,
			worktrees: false,
		},
		usage: null,
	};
}
