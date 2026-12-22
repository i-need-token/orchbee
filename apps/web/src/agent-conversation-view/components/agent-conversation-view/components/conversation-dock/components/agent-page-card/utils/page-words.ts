import { agentConversationPageMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { PageChoice } from './page-layout';

const messages = agentConversationPageMessages;

/** The titles of Antigravity CLI's pages that Orchbee has words of its own for. */
const TITLES: readonly (readonly [RegExp, MessageDescriptor])[] = [
	[/^(?:Artifacts$|Action required\b)/u, messages.titleReviews],
	[/^Antigravity CLI$/u, messages.titleHelp],
	[/^Antigravity CLI Changelog$/u, messages.titleChangelog],
	[/^Conversations$/u, messages.titleConversations],
	[/^Create New Agents$/u, messages.titleAgents],
	[/^Diff(?: \(.+\))?$/u, messages.titleDiff],
	[/^MCP(?: Servers)?$/u, messages.titleMcp],
	[/^Permission Config Editor$/u, messages.titlePermissions],
	[/^Plugins$/u, messages.titlePlugins],
	[/^Projects$/u, messages.titleProjects],
	[/^Projects › New Project$/u, messages.titleNewProject],
	[/^Rewind Conversation\b/u, messages.titleRewind],
	[/^Settings$/u, messages.titleSettings],
	[/^Skills$/u, messages.titleSkills],
	[/^(?:Submit Feedback|Review Submission Data)$/u, messages.titleFeedback],
	[/^Task Details$/u, messages.titleTask],
	[/^Tasks$/u, messages.titleTasks],
];

/** What Antigravity CLI's pages can do, by its words in lower case. */
const ACTIONS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['add rule', messages.addRule],
	['approve', messages.approve],
	['approve all', messages.approveAll],
	['complete path', messages.completePath],
	['confirm', messages.confirm],
	['continue', messages.continueOn],
	['create', messages.create],
	['delete', messages.delete],
	['delete rule', messages.deleteRule],
	['disable', messages.disable],
	['edit rule', messages.editRule],
	['enable', messages.enable],
	['install', messages.install],
	['install plugin', messages.install],
	['keep editing', messages.keepEditing],
	['kill active subagent', messages.killSubagent],
	['kill task', messages.killTask],
	['preview', messages.preview],
	['reject', messages.reject],
	['remove task from list', messages.removeTask],
	['rename', messages.rename],
	['rewind', messages.goBackHere],
	['restart', messages.restart],
	['save', messages.save],
	['select', messages.select],
	['submit', messages.submit],
	['submit feedback', messages.submit],
	['switch field', messages.nextField],
	['toggle', messages.toggle],
	['toggle enable', messages.toggle],
	['view', messages.view],
	['view diff', messages.viewDiff],
	['view output', messages.viewOutput],
]);

/** The views of Antigravity CLI's pages, by its words without the count behind them. */
const TABS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['All Changes', messages.tabAllChanges],
	['Commit Tree', messages.tabCommits],
	['Discover', messages.tabDiscover],
	['Folders', messages.tabFolders],
	['Installed', messages.tabInstalled],
	['Name', messages.tabName],
	['Per Turn', messages.tabPerTurn],
	['allowlist', messages.tabAllowed],
	['asklist', messages.tabAsked],
	['denylist', messages.tabDenied],
]);

/** The rows that add something, by Antigravity CLI's words without the plus sign before them. */
const ADDING: ReadonlyMap<string, MessageDescriptor> = new Map([
	['Add a folder…', messages.addFolder],
	['Add new hook…', messages.addHook],
	['Add new matcher…', messages.addMatcher],
	['Install from local directory…', messages.addPlugin],
	['Match all (no filter)', messages.addAll],
	['New project…', messages.addProject],
]);

/** The boxes of Antigravity CLI's forms, by what it calls them. */
const FIELDS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['Command', messages.factCommand],
	['Enter a permission rule', messages.fieldRule],
	['Install from local directory', messages.fieldFolder],
	['Name', messages.tabName],
	['Project Name', messages.fieldProject],
]);

const FACTS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['Command', messages.factCommand],
	['Description', messages.factDescription],
	['Path', messages.factPath],
	['Started', messages.factStarted],
	['Status', messages.factStatus],
]);

const STATES: ReadonlyMap<string, MessageDescriptor> = new Map([
	['cancelled', messages.stateStopped],
	['completed', messages.stateFinished],
	['done', messages.stateFinished],
	['failed', messages.stateFailed],
	['running', messages.stateRunning],
]);

/** The title of a page in Orchbee's words, which may name the Agent; null where it has none. */
export function titleWords(title: string): MessageDescriptor | null {
	return TITLES.find(([page]) => page.test(title))?.[1] ?? null;
}

/** Whether two titles are of the same page, some of which count in theirs what is left to do. */
export function samePage(title: string, other: string): boolean {
	const words = titleWords(title);
	return title === other || (words !== null && words === titleWords(other));
}

/** What an action does in Orchbee's words; null where it has none. */
export function actionWords(label: string): MessageDescriptor | null {
	return ACTIONS.get(label.toLowerCase()) ?? null;
}

/** What a row that adds something says in Orchbee's words; null where it has none. */
export function addingWords(text: string): MessageDescriptor | null {
	return ADDING.get(text) ?? null;
}

/** What the box of a form is for in Orchbee's words; null where it has none. */
export function fieldWords(hint: string): MessageDescriptor | null {
	return FIELDS.get(hint) ?? null;
}

/** What a page says beside its title in Orchbee's words; null where it has none. */
export function noteWords(note: string): MessageDescriptor | null {
	return note === 'Workspace and artifact files are left untouched.' ? messages.noteRewind : null;
}

/** A view of a page: its name in Orchbee's words, or null for none, and how much it holds. */
export function tabWords(label: string): {
	readonly name: string;
	readonly words: MessageDescriptor | null;
	readonly count: string | null;
} {
	const [, name = label, count = null] = /^(.*?)(?: \((\d+)\))?$/u.exec(label) ?? [];
	return { count, name, words: TABS.get(name) ?? null };
}

/** The name of a fact in Orchbee's words; null where it has none. */
export function factWords(label: string): MessageDescriptor | null {
	return FACTS.get(label) ?? null;
}

const MARKS: Readonly<Record<NonNullable<PageChoice['state']>, MessageDescriptor>> = {
	approved: messages.reviewed,
	down: messages.stateFailed,
	rejected: messages.turnedDown,
	up: messages.stateRunning,
};

/** What the mark before a choice says of it. */
export function markWords(state: NonNullable<PageChoice['state']>): MessageDescriptor {
	return MARKS[state];
}

/** How a background task stands in Orchbee's words, as a page writes it; null for anything else. */
export function stateWords(value: string): MessageDescriptor | null {
	return STATES.get(value.replace(/^● /u, '')) ?? null;
}
