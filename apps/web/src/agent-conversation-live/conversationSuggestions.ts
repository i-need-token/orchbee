import type { IntlShape } from '@orchbee/i18n';

import type {
	AgentConversation,
	AgentConversationSource,
	ConversationCommandGroup,
	ConversationSuggestion,
} from '../agent-conversation-model';
import type { ConversationActions } from '../agent-conversation-view';
import type {
	LiveAgentCommand,
	LiveCommandList,
	LiveFileFinder,
	LiveFileMatch,
} from './agent-conversation-live-contract';
import {
	builtInCommandWords,
	commandTime,
	needsTurns,
	otherCommandNames,
	unlistedCommand,
} from './agent-command-words';

/** How many of the files the conversation named, the latest first, `@` offers before a query. */
const NAMED_OFFERED = 8;
/** How long the Agent's commands, once listed, stand for the menu's next opening. */
const COMMANDS_KEPT_MS = 30_000;
/** A file the person named in a message, as the input box sends one: `@` and its path, whole. */
const MENTIONED = /(?:^|\s)@([^\s@]+)/gu;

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
	const known =
		command.kind === 'built-in' ? builtInCommandWords(intl, source, command.name) : null;
	let group: ConversationCommandGroup = 'skill';
	if (command.kind === 'user-command') group = 'yours';
	else if (command.kind === 'built-in') group = known?.group ?? 'agent';
	return {
		description: known === null ? command.description : known.description,
		group,
		hint: command.argumentHint ?? known?.hint ?? null,
		id: `agent:${command.name}`,
		insert: `/${command.name}`,
		kind: 'command',
		name: command.name,
	};
}

/**
 * One of the Agent's commands with the other names it goes by; none where it goes nowhere from here.
 * The menu leaves out one that works on what was said while `nothingSaid`, but for who types it.
 */
function commandSuggestions(
	intl: IntlShape,
	source: AgentConversationSource,
	command: LiveAgentCommand,
	nothingSaid: boolean,
): readonly ConversationSuggestion[] {
	const { kind, name } = command;
	const suggestion = commandSuggestion(intl, source, command);
	if (kind !== 'built-in') return [suggestion];
	if (commandTime(source, name) === 'never') return [];
	const left = unlistedCommand(source, name) || (nothingSaid && needsTurns(source, name));
	return [
		{ ...suggestion, typedOnly: left },
		...otherCommandNames(source, name).map((other) => ({
			...suggestion,
			id: `agent:${other}`,
			insert: `/${other}`,
			name: other,
			typedOnly: true,
		})),
	];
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
			const offered = query === '' ? [...new Set(named())].slice(0, NAMED_OFFERED) : [];
			findFiles(query, offered, stop.signal).then(
				(found) => answer(namedFirst(found ?? [], named()).map(fileSuggestion)),
				() => answer([]),
			);
		} else if (trigger === '/' && commands !== null) {
			void listCommands(commands).then((found) => {
				const { entries, source } = conversation();
				answer(
					(found ?? []).flatMap((command) =>
						commandSuggestions(intl, source, command, entries.length === 0),
					),
				);
			});
		} else {
			answer([]);
		}
		return () => {
			stopped = true;
			stop.abort();
		};
	};
}
