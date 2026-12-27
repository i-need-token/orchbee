import {
	agentConversationComposerMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';

import type {
	AgentConversationSource,
	ConversationCommandGroup,
} from '../agent-conversation-model';
import { agentName, type ConversationCommandTime } from '../agent-conversation-view';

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
	readonly time: ConversationCommandTime;
}

function builtIn(
	group: ConversationCommandGroup,
	description: MessageDescriptor,
	argument: Argument | null = null,
	time: ConversationCommandTime = 'any-time',
): BuiltIn {
	return { argument, description, group, time };
}

/** An argument the command cannot go without, as it would only say it needs one or open a list. */
function needs(words: MessageDescriptor): Argument {
	return { needed: true, words };
}

/** What a command has the Agent do, which it asks for where the command goes without. */
const INSTRUCTION: Argument = { needed: false, words: messages.agentCommandArgumentInstruction };
/** What the person wants to know, likewise. */
const QUESTION: Argument = { needed: false, words: messages.agentCommandArgumentAsked };

/**
 * Antigravity CLI's own commands, as the release Orchbee follows lists them, but for those the
 * conversation always does itself; one it lists that is not here keeps its name alone, among its others.
 * What follows each is as its own usage says, since its list names none. `context` goes to the Agent
 * only until it told the conversation how much it uses, and `usage`, its page of quotas, until it told
 * of one.
 */
const ANTIGRAVITY = new Map<string, BuiltIn>([
	[
		'add-dir',
		builtIn('agent', messages.agentCommandAddDir, needs(messages.agentCommandArgumentFolder)),
	],
	['agents', builtIn('view', messages.agentCommandAgents)],
	['agy-customizations', builtIn('skill', messages.agentCommandCustomizations, QUESTION)],
	['antigravity-guide', builtIn('skill', messages.agentCommandGuide, QUESTION)],
	['artifact', builtIn('view', messages.agentCommandArtifact)],
	['browser', builtIn('skill', messages.agentCommandBrowser, INSTRUCTION)],
	[
		'btw',
		builtIn('conversation', messages.agentCommandBtw, needs(messages.agentCommandArgumentQuestion)),
	],
	['changelog', builtIn('view', messages.agentCommandChangelog)],
	['config', builtIn('agent', messages.agentCommandConfig)],
	['context', builtIn('view', messages.commandContext)],
	['credits', builtIn('view', messages.agentCommandCredits)],
	['diff', builtIn('view', messages.agentCommandDiff)],
	[
		'effort',
		builtIn('model', messages.agentCommandEffort, needs(messages.agentCommandArgumentLevel)),
	],
	['goal', builtIn('skill', messages.agentCommandGoal, INSTRUCTION)],
	['grill-me', builtIn('skill', messages.agentCommandGrillMe, INSTRUCTION)],
	['hooks', builtIn('agent', messages.agentCommandHooks)],
	['learn', builtIn('skill', messages.agentCommandLearn)],
	['mcp', builtIn('agent', messages.agentCommandMcp)],
	['permissions', builtIn('agent', messages.agentCommandPermissions)],
	['plan', builtIn('skill', messages.agentCommandPlan, INSTRUCTION)],
	['plugin', builtIn('agent', messages.agentCommandPlugin)],
	['projects', builtIn('agent', messages.agentCommandProjects)],
	[
		'rename',
		builtIn('conversation', messages.agentCommandRename, needs(messages.agentCommandArgumentName)),
	],
	['rewind', builtIn('conversation', messages.agentCommandRewind, null, 'between-turns')],
	['run-workflow', builtIn('skill', messages.agentCommandRunWorkflow, INSTRUCTION)],
	['schedule', builtIn('skill', messages.agentCommandSchedule, INSTRUCTION)],
	['skills', builtIn('view', messages.agentCommandSkills)],
	['swarm', builtIn('skill', messages.agentCommandSwarm, INSTRUCTION)],
	['tasks', builtIn('view', messages.agentCommandTasks)],
	['usage', builtIn('view', messages.commandUsage)],
]);

/** Its commands that work on what was said, beside those listed as being about the conversation. */
const ANTIGRAVITY_TURNS: ReadonlySet<string> = new Set([
	'clear',
	'compact',
	'context',
	'copy',
	'fork',
]);

/**
 * The commands Antigravity CLI lists that the menu leaves out, with when each goes for who types it:
 * those about how it draws itself or its keys, which the conversation draws in its own way, and those
 * that end or replace the Agent, which its Panel does. Those that work only in a screen or a program
 * of their own go nowhere.
 */
const ANTIGRAVITY_UNLISTED: ReadonlyMap<string, ConversationCommandTime> = new Map([
	['detach', 'never'],
	['exit', 'any-time'],
	['feedback', 'any-time'],
	['help', 'any-time'],
	['keybindings', 'never'],
	['logout', 'any-time'],
	['open', 'never'],
	['record', 'never'],
	['remote-control', 'any-time'],
	['statusline', 'any-time'],
	['theme', 'any-time'],
	['thinking', 'any-time'],
	['title', 'any-time'],
	['upgrade', 'any-time'],
	['voice', 'never'],
]);

/** The other names Antigravity CLI takes some of its commands by. */
const ANTIGRAVITY_ALIASES: ReadonlyMap<string, string> = new Map([
	['quit', 'exit'],
	['settings', 'config'],
	['undo', 'rewind'],
]);

/** What Orchbee knows of an Agent's own commands. */
interface CommandBook {
	readonly aliases: ReadonlyMap<string, string>;
	readonly listed: ReadonlyMap<string, BuiltIn>;
	readonly turns: ReadonlySet<string>;
	readonly unlisted: ReadonlyMap<string, ConversationCommandTime>;
}

const EMPTY: CommandBook = {
	aliases: new Map(),
	listed: new Map(),
	turns: new Set(),
	unlisted: new Map(),
};
const BOOKS: Readonly<Record<AgentConversationSource, CommandBook>> = {
	antigravity: {
		aliases: ANTIGRAVITY_ALIASES,
		listed: ANTIGRAVITY,
		turns: ANTIGRAVITY_TURNS,
		unlisted: ANTIGRAVITY_UNLISTED,
	},
	'claude-code': EMPTY,
	codex: EMPTY,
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
	const known = BOOKS[source].listed.get(name);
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
	const argument = BOOKS[source].listed.get(name)?.argument ?? null;
	return argument?.needed === true ? intl.formatMessage(argument.words) : null;
}

/** Whether the menu leaves out the Agent's own command by this name, which who types it may still send. */
export function unlistedCommand(source: AgentConversationSource, name: string): boolean {
	return BOOKS[source].unlisted.has(name);
}

/** The other names the Agent takes its own command by this name by, which only who types them uses. */
export function otherCommandNames(
	source: AgentConversationSource,
	name: string,
): readonly string[] {
	return [...BOOKS[source].aliases].filter(([, known]) => known === name).map(([other]) => other);
}

/** Whether the Agent's own command by this name works on what was said, so that it needs some of it. */
export function needsTurns(source: AgentConversationSource, name: string): boolean {
	const { listed, turns } = BOOKS[source];
	return turns.has(name) || listed.get(name)?.group === 'conversation';
}

/** When the Agent takes its own command by this name, or another name of it, from the conversation. */
export function commandTime(
	source: AgentConversationSource,
	name: string,
): ConversationCommandTime {
	const { aliases, listed, unlisted } = BOOKS[source];
	const known = aliases.get(name) ?? name;
	return listed.get(known)?.time ?? unlisted.get(known) ?? 'any-time';
}
