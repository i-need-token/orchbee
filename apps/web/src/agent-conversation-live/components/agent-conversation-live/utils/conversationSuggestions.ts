import {
	agentConversationComposerMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';

import type {
	AgentConversation,
	AgentConversationSource,
	ConversationCommandGroup,
	ConversationSuggestion,
} from '../../../../agent-conversation-model';
import { agentName, type ConversationActions } from '../../../../agent-conversation-view';
import type {
	LiveAgentCommand,
	LiveCommandList,
	LiveFileFinder,
	LiveFileMatch,
} from '../../../agent-conversation-live-contract';

const messages = agentConversationComposerMessages;
/** How long the Agent's commands, once listed, stand for the menu's next opening. */
const COMMANDS_KEPT_MS = 30_000;
/** A file the person named in a message, as the input box sends one: `@` and its path, whole. */
const MENTIONED = /(?:^|\s)@([^\s@]+)/gu;

/** What Orchbee says of one of the Agent's own commands, and where the menu lists it. */
interface BuiltIn {
	readonly group: ConversationCommandGroup;
	readonly description: MessageDescriptor;
}

function builtIn(group: ConversationCommandGroup, description: MessageDescriptor): BuiltIn {
	return { description, group };
}

/**
 * Antigravity CLI's own commands, as the release Orchbee follows lists them, but for those the
 * conversation does itself; one it lists that is not here keeps its name alone, among its others.
 */
const ANTIGRAVITY = new Map<string, BuiltIn>([
	['add-dir', builtIn('agent', messages.agentCommandAddDir)],
	['agents', builtIn('view', messages.agentCommandAgents)],
	['artifact', builtIn('view', messages.agentCommandArtifact)],
	['btw', builtIn('conversation', messages.agentCommandBtw)],
	['changelog', builtIn('view', messages.agentCommandChangelog)],
	['config', builtIn('agent', messages.agentCommandConfig)],
	['copy', builtIn('conversation', messages.agentCommandCopy)],
	['effort', builtIn('model', messages.agentCommandEffort)],
	['exit', builtIn('agent', messages.agentCommandExit)],
	['fork', builtIn('conversation', messages.agentCommandFork)],
	['help', builtIn('view', messages.agentCommandHelp)],
	['record', builtIn('agent', messages.agentCommandRecord)],
	['remote-control', builtIn('agent', messages.agentCommandRemoteControl)],
	['rename', builtIn('conversation', messages.agentCommandRename)],
	['rewind', builtIn('conversation', messages.agentCommandRewind)],
	['schedule', builtIn('agent', messages.agentCommandSchedule)],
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

/** A file or folder the person can name after `@`, as the Agent reads it. */
/** A path as the input box and the Agent's record both name it: forward slashes, none at the end. */
function plainPath(path: string): string {
	return path.replaceAll('\\', '/').replace(/\/+$/u, '');
}

/**
 * The files this conversation named, the latest first: those the person mentioned in a message and
 * those the Agent created, changed or moved, by the paths its record holds, which can be whole.
 */
function namedFiles(conversation: AgentConversation): readonly string[] {
	const named: string[] = [];
	for (const entry of conversation.entries) {
		if (entry.kind !== 'turn') continue;
		const said = entry.prompt?.text;
		if (said?.kind === 'inline') {
			for (const [, path] of said.text.matchAll(MENTIONED))
				if (path !== undefined) named.push(path);
		}
		for (const item of entry.items) {
			if (item.kind !== 'tool') continue;
			for (const { movedTo, path } of item.changes) named.push(movedTo ?? path);
		}
	}
	return named.map(plainPath).reverse();
}

/**
 * The files found, those this conversation named first, the latest named the first, and the others
 * after them in the order they were found. A path found names a file the conversation named where
 * the record's path is it or ends with it.
 */
function namedFirst(found: readonly LiveFileMatch[], named: readonly string[]): LiveFileMatch[] {
	if (named.length === 0) return [...found];
	const rank = (path: string): number => {
		const plain = plainPath(path);
		const index = named.findIndex((one) => one === plain || one.endsWith(`/${plain}`));
		return index === -1 ? named.length : index;
	};
	return found
		.map((match, order) => ({ match, order, rank: rank(match.path) }))
		.sort((one, other) => one.rank - other.rank || one.order - other.order)
		.map(({ match }) => match);
}

function fileSuggestion({ kind, path }: LiveFileMatch): ConversationSuggestion {
	return {
		description: null,
		group: null,
		hint: null,
		id: `${kind}:${path}`,
		insert: `@${path}`,
		kind,
		name: path,
	};
}

/**
 * One of the Agent's commands as the menu lists it: one built into the Agent in Orchbee's words,
 * where it has them, the person's own commands, skills and those plugins bring in their own.
 */
function commandSuggestion(
	intl: IntlShape,
	source: AgentConversationSource,
	command: LiveAgentCommand,
): ConversationSuggestion {
	const known = command.kind === 'built-in' ? BUILT_INS[source].get(command.name) : undefined;
	let group: ConversationCommandGroup = 'skill';
	if (command.kind === 'user-command') group = 'yours';
	else if (command.kind === 'built-in') group = known?.group ?? 'agent';
	return {
		description:
			known === undefined
				? command.description
				: intl.formatMessage(known.description, { agent: agentName(intl, source) }),
		group,
		hint: command.argumentHint,
		id: `agent:${command.name}`,
		insert: `/${command.name}`,
		kind: 'command',
		name: command.name,
	};
}

/**
 * What the input box suggests from here: the files after `@`, those the conversation named first,
 * and after `/` the Agent's commands, listed once while the menu shows and kept a little while for
 * its next opening; each arrives in one batch. Nothing is suggested where neither can be listed.
 */
export function conversationSuggestions(
	intl: IntlShape,
	conversation: () => AgentConversation,
	findFiles: LiveFileFinder | null,
	commands: LiveCommandList | null,
): ConversationActions['suggest'] | undefined {
	if (findFiles === null && commands === null) return undefined;
	// The files named are read again only once the conversation has changed.
	let read: { readonly from: AgentConversation; readonly files: readonly string[] } | null = null;
	const named = (): readonly string[] => {
		const now = conversation();
		if (read?.from !== now) read = { files: namedFiles(now), from: now };
		return read.files;
	};
	let listed: {
		readonly at: number;
		readonly commands: Promise<readonly LiveAgentCommand[] | null>;
	} | null = null;
	const listCommands = (list: LiveCommandList): Promise<readonly LiveAgentCommand[] | null> => {
		const now = Date.now();
		if (listed !== null && now - listed.at < COMMANDS_KEPT_MS) return listed.commands;
		const asked = list().catch(() => null);
		const entry = { at: now, commands: asked };
		listed = entry;
		// A list that did not come is asked for again the next time.
		void asked.then((found) => {
			if (found === null && listed === entry) listed = null;
		});
		return asked;
	};
	return (trigger, query, receive) => {
		let stopped = false;
		const stop = new AbortController();
		const answer = (suggestions: readonly ConversationSuggestion[]): void => {
			if (!stopped) receive({ more: false, suggestions });
		};
		if (trigger === '@' && findFiles !== null) {
			findFiles(query, stop.signal).then(
				(found) => answer(namedFirst(found ?? [], named()).map(fileSuggestion)),
				() => answer([]),
			);
		} else if (trigger === '/' && commands !== null) {
			void listCommands(commands).then((found) =>
				answer(
					(found ?? []).map((command) => commandSuggestion(intl, conversation().source, command)),
				),
			);
		} else {
			answer([]);
		}
		return () => {
			stopped = true;
			stop.abort();
		};
	};
}
