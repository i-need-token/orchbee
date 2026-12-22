import { agentConversationPageMessages, type MessageDescriptor } from '@orchbee/i18n';

import type { PageChoice } from '../types/page-layout';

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
	[/^Welcome to the Antigravity CLI\./u, messages.titleSignIn],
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

/** The ways to sign in, by Antigravity CLI's words. */
const WAYS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['1. Continue with Google', messages.signInGoogle],
	['2. Use enterprise SSO', messages.signInSso],
]);

/** What a page asks, in Orchbee's words, with its answers. */
interface AskWords {
	/** The question, which may name what it is about. */
	readonly question: MessageDescriptor;
	readonly yes: MessageDescriptor;
	readonly no: MessageDescriptor;
	/** Whether a yes takes something away. */
	readonly destructive: boolean;
}

const ASKS: ReadonlyMap<string, AskWords> = new Map([
	[
		'Cancel project creation?',
		{
			destructive: true,
			no: messages.keepEditing,
			question: messages.askCancelProject,
			yes: messages.discard,
		},
	],
	[
		'Delete?',
		{
			destructive: true,
			no: messages.askCancel,
			question: messages.askDelete,
			yes: messages.delete,
		},
	],
	[
		'Submit',
		{
			destructive: false,
			no: messages.askSubmitReviewNo,
			question: messages.askSubmitReview,
			yes: messages.askSubmitReviewYes,
		},
	],
	[
		'Switch? Starts a new conversation',
		{
			destructive: false,
			no: messages.askCancel,
			question: messages.askSwitch,
			yes: messages.askSwitchTo,
		},
	],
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

/** What a choice says in Orchbee's words; null where it has none. */
export function choiceWords(text: string): MessageDescriptor | null {
	return WAYS.get(text) ?? null;
}

/** What the title of some rows says in Orchbee's words; null where it has none. */
export function headingWords(text: string): MessageDescriptor | null {
	return text === 'Select login method:' ? messages.signInWays : null;
}

/** What a page asks and its answers in Orchbee's words; null where it has none. */
export function askWords(question: string): AskWords | null {
	return ASKS.get(question) ?? null;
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
