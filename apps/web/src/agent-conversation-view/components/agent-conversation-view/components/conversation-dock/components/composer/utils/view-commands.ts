import { agentConversationComposerMessages, type MessageDescriptor } from '@orchbee/i18n';

import type {
	AgentConversationSource,
	ConversationCommandGroup,
} from '../../../../../../../../agent-conversation-model';

/** What one of the Agent's commands does that the conversation does itself, with its own parts. */
export type ViewCommandWork = 'compact' | 'earlier' | 'fresh' | 'model' | 'usage';

/** One of the Agent's commands that the conversation does itself rather than send to the Agent. */
export interface ViewCommand {
	/** The name after the `/`, as the Agent takes it. */
	readonly name: string;
	readonly group: ConversationCommandGroup;
	readonly work: ViewCommandWork;
	/** What choosing it does, in words for the person. */
	readonly description: MessageDescriptor;
}

const messages = agentConversationComposerMessages;

const FRESH = { description: messages.commandFresh, group: 'conversation', work: 'fresh' } as const;
const EARLIER = {
	description: messages.commandEarlier,
	group: 'conversation',
	name: 'resume',
	work: 'earlier',
} as const;
const COMPACT = {
	description: messages.commandCompact,
	group: 'conversation',
	name: 'compact',
	work: 'compact',
} as const;
const MODEL = {
	description: messages.commandModel,
	group: 'model',
	name: 'model',
	work: 'model',
} as const;
const USAGE = { description: messages.commandUsage, group: 'view', work: 'usage' } as const;
const CONTEXT = {
	description: messages.commandContext,
	group: 'view',
	name: 'context',
	work: 'usage',
} as const;

/**
 * The commands of each Agent, as the version of it Orchbee follows names them, that the conversation
 * has parts of its own for: starting a new conversation, opening an earlier one, compacting, the
 * model menu, and the usage details. Choosing one does it here, and nothing goes to the Agent.
 */
const VIEW_COMMANDS: Readonly<Record<AgentConversationSource, readonly ViewCommand[]>> = {
	antigravity: [
		{ ...FRESH, name: 'clear' },
		EARLIER,
		COMPACT,
		MODEL,
		{ ...USAGE, name: 'usage' },
		CONTEXT,
	],
	'claude-code': [
		{ ...FRESH, name: 'clear' },
		EARLIER,
		COMPACT,
		MODEL,
		{ ...USAGE, name: 'usage' },
		CONTEXT,
	],
	codex: [{ ...FRESH, name: 'new' }, EARLIER, COMPACT, MODEL, { ...USAGE, name: 'status' }],
};

/** The Agent's commands that the conversation does itself, of those `can` says it can do now. */
export function viewCommands(
	source: AgentConversationSource,
	can: (work: ViewCommandWork) => boolean,
): readonly ViewCommand[] {
	return VIEW_COMMANDS[source].filter(({ work }) => can(work));
}

/** The command a message is in full, as `compact` for `/compact`; null for any other message. */
export function bareCommand(text: string): string | null {
	const match = /^\/(\S+)$/u.exec(text.trim());
	return match === null ? null : (match[1] ?? null);
}

/** The command a message starts with, as `/compact`; null for a message that starts with none. */
export function commandOf(text: string): string | null {
	const trimmed = text.trimStart();
	return trimmed.startsWith('/') ? (trimmed.split(/\s/u, 1)[0] ?? null) : null;
}
