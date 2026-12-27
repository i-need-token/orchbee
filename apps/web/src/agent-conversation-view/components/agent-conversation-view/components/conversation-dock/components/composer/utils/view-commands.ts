import { agentConversationComposerMessages, type MessageDescriptor } from '@orchbee/i18n';

import type {
	AgentConversationSource,
	ConversationCommandGroup,
} from '../../../../../../../../agent-conversation-model';
import type { ConversationSwitches } from '../../../../../types/conversation-switches';
import type { ComposerNoteCause } from '../types/composer-parts';

/** What one of the Agent's commands does that the conversation does itself, with its own parts. */
export type ViewCommandWork =
	| 'compact'
	| 'context'
	| 'copy'
	| 'earlier'
	| 'fork'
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
	/** What choosing it does, in its row of the "/" menu. */
	readonly description: MessageDescriptor;
	/** Where in the "/" menu it stands. */
	readonly group: ConversationCommandGroup;
	/** Whether the "/" menu leaves it out until the person types its name. */
	readonly typedOnly: boolean;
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
	return { aliases: [], argument: null, description, group, name, typedOnly: false, work };
}

const COMPACT = listed('compact', 'compact', 'conversation', messages.commandCompact);
const CONTEXT = listed('context', 'context', 'view', messages.commandContext);
const EARLIER = listed('resume', 'earlier', 'conversation', messages.commandEarlier);
const FORK = listed('fork', 'fork', 'conversation', messages.commandFork);
const FRESH = listed('clear', 'fresh', 'conversation', messages.commandFresh);
const MODEL = listed('model', 'model', 'model', messages.commandModel);
const USAGE = listed('usage', 'usage', 'view', messages.commandUsage);

/**
 * The commands of each Agent, as the version of it Orchbee follows names them, that the conversation
 * has parts of its own for: starting a new conversation, opening an earlier one, going on in a copy of
 * this one, compacting, the model menu, the details of its context and of the person's quota, the
 * last answer to copy, opening a file, and the menu of commands itself. Choosing one does it here, and nothing the person typed goes to
 * the Agent.
 */
const VIEW_COMMANDS: Readonly<Record<AgentConversationSource, readonly ViewCommand[]>> = {
	antigravity: [
		{ ...FRESH, aliases: ['new'] },
		{ ...EARLIER, aliases: ['conversation', 'switch'] },
		{ ...FORK, aliases: ['branch'] },
		COMPACT,
		listed('copy', 'copy', 'conversation', messages.commandCopy),
		MODEL,
		USAGE,
		CONTEXT,
		{
			...listed('open', 'open', 'view', messages.commandOpen),
			argument: messages.commandOpenArgument,
		},
		{ ...listed('help', 'help', 'view', messages.commandHelp), typedOnly: true },
	],
	'claude-code': [FRESH, EARLIER, COMPACT, MODEL, USAGE, CONTEXT],
	codex: [{ ...FRESH, name: 'new' }, EARLIER, COMPACT, MODEL, { ...USAGE, name: 'status' }],
};

/** The command that has an Agent show what fills its context, part by part, on a page of its own. */
const CONTEXT_PAGES: Readonly<Partial<Record<AgentConversationSource, string>>> = {
	antigravity: '/context',
};

/** What to send the Agent for that page; null for an Agent without one. */
export function contextPageCommand(source: AgentConversationSource): string | null {
	return CONTEXT_PAGES[source] ?? null;
}

/** The Agent's commands that the conversation does itself, of those `can` says it can do now. */
export function viewCommands(
	source: AgentConversationSource,
	can: (work: ViewCommandWork) => boolean,
): readonly ViewCommand[] {
	return VIEW_COMMANDS[source].filter(({ work }) => can(work));
}

/** The way a command takes to another conversation, and what a note about its being held goes by. */
interface ViewCommandLeaving {
	readonly way: keyof Pick<ConversationSwitches, 'copy' | 'earlier' | 'fresh'>;
	readonly cause: ComposerNoteCause;
}

/** How `work` leaves the conversation for another one; null for what stays in this one. */
export function leaving(work: ViewCommandWork): ViewCommandLeaving | null {
	switch (work) {
		case 'earlier':
			return { cause: 'earlier-held', way: 'earlier' };
		case 'fork':
			return { cause: 'fork-held', way: 'copy' };
		case 'fresh':
			return { cause: 'fresh-held', way: 'fresh' };
		default:
			return null;
	}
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
