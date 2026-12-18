import {
	agentConversationComposerMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';

import type {
	AgentConversationSource,
	ConversationCommandGroup,
} from '../../../../agent-conversation-model';
import { agentName } from '../../../../agent-conversation-view';

const messages = agentConversationComposerMessages;

/** What follows one of the Agent's own commands, and whether it can go without it. */
interface Argument {
	readonly words: MessageDescriptor;
	readonly needed: boolean;
}

/** What Orchbee says of one of the Agent's own commands, where the menu lists it, and what follows it. */
interface BuiltIn {
	readonly group: ConversationCommandGroup;
	readonly description: MessageDescriptor;
	readonly argument: Argument | null;
}

function builtIn(
	group: ConversationCommandGroup,
	description: MessageDescriptor,
	argument: Argument | null = null,
): BuiltIn {
	return { argument, description, group };
}

/** An argument the command cannot go without, as it would only say it needs one or open a list. */
function needs(words: MessageDescriptor): Argument {
	return { needed: true, words };
}

/** An argument the command can go without. */
function takes(words: MessageDescriptor): Argument {
	return { needed: false, words };
}

/**
 * Antigravity CLI's own commands, as the release Orchbee follows lists them, but for those the
 * conversation does itself; one it lists that is not here keeps its name alone, among its others.
 * What follows each is as its own usage says, since its list names none.
 */
const ANTIGRAVITY = new Map<string, BuiltIn>([
	[
		'add-dir',
		builtIn('agent', messages.agentCommandAddDir, needs(messages.agentCommandArgumentFolder)),
	],
	['agents', builtIn('view', messages.agentCommandAgents)],
	['artifact', builtIn('view', messages.agentCommandArtifact)],
	[
		'btw',
		builtIn('conversation', messages.agentCommandBtw, needs(messages.agentCommandArgumentQuestion)),
	],
	['changelog', builtIn('view', messages.agentCommandChangelog)],
	['config', builtIn('agent', messages.agentCommandConfig)],
	['copy', builtIn('conversation', messages.agentCommandCopy)],
	[
		'effort',
		builtIn('model', messages.agentCommandEffort, needs(messages.agentCommandArgumentLevel)),
	],
	['exit', builtIn('agent', messages.agentCommandExit)],
	['fork', builtIn('conversation', messages.agentCommandFork)],
	['help', builtIn('view', messages.agentCommandHelp)],
	['record', builtIn('agent', messages.agentCommandRecord)],
	['remote-control', builtIn('agent', messages.agentCommandRemoteControl)],
	[
		'rename',
		builtIn('conversation', messages.agentCommandRename, needs(messages.agentCommandArgumentName)),
	],
	['rewind', builtIn('conversation', messages.agentCommandRewind)],
	[
		'schedule',
		builtIn(
			'agent',
			messages.agentCommandSchedule,
			takes(messages.agentCommandArgumentInstruction),
		),
	],
	['statusline', builtIn('agent', messages.agentCommandStatusline)],
	['tasks', builtIn('view', messages.agentCommandTasks)],
	['theme', builtIn('agent', messages.agentCommandTheme)],
	['thinking', builtIn('view', messages.agentCommandThinking)],
	['title', builtIn('agent', messages.agentCommandTitle)],
]);

const BUILT_INS: Readonly<Record<AgentConversationSource, ReadonlyMap<string, BuiltIn>>> = {
	antigravity: ANTIGRAVITY,
	'claude-code': new Map(),
	codex: new Map(),
};

/** Orchbee's words for one of the Agent's own commands. */
export interface AgentCommandWords {
	readonly group: ConversationCommandGroup;
	readonly description: string;
	/** What follows it, as the input box shows it faint after the command; null for nothing. */
	readonly hint: string | null;
}

/** What Orchbee says of the Agent's own command by this name; null where it has no words for it. */
export function builtInCommandWords(
	intl: IntlShape,
	source: AgentConversationSource,
	name: string,
): AgentCommandWords | null {
	const known = BUILT_INS[source].get(name);
	if (known === undefined) return null;
	return {
		description: intl.formatMessage(known.description, { agent: agentName(intl, source) }),
		group: known.group,
		hint: known.argument === null ? null : intl.formatMessage(known.argument.words),
	};
}

/**
 * What the Agent's own command by this name cannot go without after it, as the input box shows it;
 * null for one that goes alone.
 */
export function neededCommandArgument(
	intl: IntlShape,
	source: AgentConversationSource,
	name: string,
): string | null {
	const argument = BUILT_INS[source].get(name)?.argument ?? null;
	return argument?.needed === true ? intl.formatMessage(argument.words) : null;
}
