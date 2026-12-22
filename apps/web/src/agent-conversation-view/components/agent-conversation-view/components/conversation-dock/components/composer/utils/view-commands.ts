import { agentConversationComposerMessages, type MessageDescriptor } from '@orchbee/i18n';

import type {
	AgentConversationSource,
	ConversationCommandGroup,
} from '../../../../../../../../agent-conversation-model';

/** What one of the Agent's commands does that the conversation does itself, with its own parts. */
export type ViewCommandWork =
	| 'compact'
	| 'copy'
	| 'earlier'
	| 'fresh'
	| 'help'
	| 'model'
	| 'open'
	| 'usage';

/** One of the Agent's commands that the conversation does itself rather than send to the Agent. */
export interface ViewCommand {
	/** The name after the `/`, as the Agent takes it. */
	readonly name: string;
	/** The other names the Agent takes it by, which only who types them uses. */
	readonly aliases: readonly string[];
	/** How the "/" menu lists it, with what choosing it does; null for one it leaves out. */
	readonly listed: {
		readonly description: MessageDescriptor;
		readonly group: ConversationCommandGroup;
	} | null;
	readonly work: ViewCommandWork;
	/** What must follow it, as the box shows it faint after it; null for one that takes nothing. */
	readonly argument: MessageDescriptor | null;
}

const messages = agentConversationComposerMessages;

/** One the menu lists in `group`, under the Agent's own name for it. */
function listed(
	name: string,
	work: ViewCommandWork,
	group: ConversationCommandGroup,
	description: MessageDescriptor,
): ViewCommand {
	return { aliases: [], argument: null, listed: { description, group }, name, work };
}

const COMPACT = listed('compact', 'compact', 'conversation', messages.commandCompact);
const CONTEXT = listed('context', 'usage', 'view', messages.commandContext);
const EARLIER = listed('resume', 'earlier', 'conversation', messages.commandEarlier);
const FRESH = listed('clear', 'fresh', 'conversation', messages.commandFresh);
const MODEL = listed('model', 'model', 'model', messages.commandModel);
const USAGE = listed('usage', 'usage', 'view', messages.commandUsage);

/**
 * The commands of each Agent, as the version of it Orchbee follows names them, that the conversation
 * has parts of its own for: starting a new conversation, opening an earlier one, compacting, the
 * model menu, the usage details, the last answer to copy, opening a file, and the menu of commands
 * itself. Choosing one does it here, and nothing goes to the Agent.
 */
const VIEW_COMMANDS: Readonly<Record<AgentConversationSource, readonly ViewCommand[]>> = {
	antigravity: [
		{ ...FRESH, aliases: ['new'] },
		{ ...EARLIER, aliases: ['conversation', 'switch'] },
		COMPACT,
		listed('copy', 'copy', 'conversation', messages.commandCopy),
		MODEL,
		USAGE,
		CONTEXT,
		{
			...listed('open', 'open', 'view', messages.commandOpen),
			argument: messages.commandOpenArgument,
		},
		{ aliases: [], argument: null, listed: null, name: 'help', work: 'help' },
	],
	'claude-code': [FRESH, EARLIER, COMPACT, MODEL, USAGE, CONTEXT],
	codex: [{ ...FRESH, name: 'new' }, EARLIER, COMPACT, MODEL, { ...USAGE, name: 'status' }],
};

/** The Agent's commands that the conversation does itself, of those `can` says it can do now. */
export function viewCommands(
	source: AgentConversationSource,
	can: (work: ViewCommandWork) => boolean,
): readonly ViewCommand[] {
	return VIEW_COMMANDS[source].filter(({ work }) => can(work));
}

/** One of the Agent's commands as a message names it: its name without the slash, and what follows. */
export interface TypedCommand {
	readonly name: string;
	/** What follows it; empty for nothing. */
	readonly rest: string;
}

/** A slash, a command's name, and what follows it; a path that starts a message has no such name. */
const COMMAND = /^\/([A-Za-z0-9][A-Za-z0-9_:.-]*)(?:\s+(.*))?$/su;

/** The command a message starts with; null for a message that starts with none. */
export function typedCommand(text: string): TypedCommand | null {
	const match = COMMAND.exec(text.trim());
	if (match === null) return null;
	const [, name = '', rest = ''] = match;
	return { name, rest };
}

/**
 * The one of `commands` the conversation does for `typed`; null for one that goes to the Agent, as
 * where more follows it than the conversation's own part takes.
 */
export function viewCommandOf(
	commands: readonly ViewCommand[],
	{ name, rest }: TypedCommand,
): ViewCommand | null {
	const known = commands.find((one) => one.name === name || one.aliases.includes(name));
	if (known === undefined || (rest !== '' && known.argument === null)) return null;
	return known;
}
