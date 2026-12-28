import {
	agentConversationMessages,
	agentConversationPageMessages,
	agentConversationRequestsMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';

import {
	subagentName,
	withoutDirectionControls,
	type FileDecision,
} from '../../../../../../../../agent-conversation-policy';
import { formatDuration, shortTime } from '../../../../../utils/conversation-format';
import { HOOKS_REVIEW } from '../constants/page-titles';
import { SIGN_IN_STEPS, SIGN_IN_TEXTS } from '../constants/sign-in-texts';
import type { PageAge, PageChoice, PageFact } from '../types/page-layout';
import { pageAge } from './pageAge';

const messages = agentConversationPageMessages;

/** Antigravity CLI's title of the page that asks where permission rules are kept. */
const SCOPES = 'Permission Config Editor';

/** The titles of Antigravity CLI's pages that Orchbee has words of its own for. */
const TITLES: readonly (readonly [RegExp, MessageDescriptor])[] = [
	[/^(?:Artifacts$|Action required\b)/u, messages.titleReviews],
	[/^Antigravity CLI$/u, messages.titleHelp],
	[/^Antigravity CLI Changelog$/u, messages.titleChangelog],
	[/^Configure .+$/u, messages.titleSetup],
	[/^Context Usage$/u, messages.titleContext],
	[/^Conversations$/u, messages.titleConversations],
	[/^Create New Agents$/u, messages.titleAgents],
	[/^Diff(?: \(.+\))?$/u, messages.titleDiff],
	[/^Hooks$/u, messages.titleHooks],
	[/^MCP(?: Servers)?$/u, messages.titleMcp],
	[/^Permission Config Editor$/u, messages.titlePermissions],
	[/^Plugins$/u, messages.titlePlugins],
	[/^Projects$/u, messages.titleProjects],
	[/^Projects › New Project$/u, messages.titleNewProject],
	[/^Projects › .+$/u, messages.titleEditProject],
	[HOOKS_REVIEW, messages.titleHooksReview],
	[/^Rewind Conversation\b/u, messages.titleRewind],
	[/^Settings$/u, messages.titleSettings],
	[/^Skills$/u, messages.titleSkills],
	[/^(?:Submit Feedback|Review Submission Data)$/u, messages.titleFeedback],
	[/^Task Details$/u, messages.titleTask],
	[/^Tasks$/u, messages.titleTasks],
	[/^Terms of Service & Data Use$/u, messages.titleTerms],
	[/^Welcome to Antigravity CLI!$/u, messages.titleFirstRun],
	[/^Welcome to the Antigravity CLI\./u, messages.titleSignIn],
	[/\bYou are currently not signed in\.$/u, messages.titleSignIn],
];

/** The project or the plugin a page is about, which its title names. */
const NAMED = /^(?:Configure|Projects ›|Review hooks before \w+) (.+)$/u;

/** The pages of permission rules: what they do, where the rules apply and which of them it is. */
const RULES =
	/^(Permissions|Add Rule|Edit Rule) — (Project|Global|Shared with (.+?))(?: — (allowlist|asklist|denylist))?$/u;
const RULE_TITLES: ReadonlyMap<string, MessageDescriptor> = new Map([
	['Add Rule', messages.titleAddRule],
	['Edit Rule', messages.titleEditRule],
	['Permissions', messages.titleRules],
]);

/** Where permission rules apply, by Antigravity CLI's words. */
const SCOPE = /^(?:Project|Global|Shared with (.+))$/u;

/** What Antigravity CLI's pages say in a line of their own, some of it only where they hold nothing. */
const TEXTS: readonly (readonly [RegExp, MessageDescriptor])[] = [
	...SIGN_IN_TEXTS,
	[/^AI coding agents are known to have certain security risks\b/u, messages.termsRisks],
	[/^Auto-compact at (\S+) tokens\b/u, messages.usageCompact],
	[/^Choose your color scheme:$/u, messages.firstRunBody],
	[/^Create New Agents$/u, messages.agentsAdd],
	[/^Create new skills$/u, messages.skillsAdd],
	[/^Google does not control the availability\b/u, messages.pluginsOfOthers],
	[/^Hook commands could not be loaded for preview\.$/u, messages.hooksUnread],
	[/^No (?:allow|ask|deny)list rules\.$/u, messages.emptyRules],
	[/^No artifacts$/u, messages.emptyReviews],
	[/^No background tasks\.$/u, messages.emptyTasks],
	[/^No conversations available\.$/u, messages.emptyConversations],
	[
		/^No (?:conversations matched|(?:installed|marketplace) plugins match your search)\.$/u,
		messages.noMatch,
	],
	[/^No hooks configured$/u, messages.emptyHooks],
	[/^No MCP servers configured\.$/u, messages.emptyMcp],
	[/^No plugins (?:connected|installed) yet\./u, messages.emptyPlugins],
	[/^No skills found\.$/u, messages.emptySkills],
	[/^Rules that apply only to this project\b/u, messages.scopeProjectAbout],
	[/^Rules that apply to all (.+) products$/u, messages.scopeSharedAbout],
	[/^Rules that apply to all products$/u, messages.scopeGlobalAbout],
	[/^The (\S+) MCP server requires configuration parameters\b/u, messages.setupServer],
	[/^⚠ Hooks run local commands automatically\b/u, messages.hooksWarning],
	[/^⚠ Hooks run shell commands with your full permissions\.$/u, messages.hooksPermissions],
	[/^\(no output\)$/u, agentConversationMessages.noOutput],
];

/**
 * What Antigravity CLI says on a page it is not done with, in place of what that holds, or above a
 * form the person handed in.
 */
const BUSY: readonly (readonly [RegExp, MessageDescriptor])[] = [
	...SIGN_IN_STEPS,
	[/^Enabling (.+?) and starting its MCP servers\b/u, messages.busyEnabling],
	[/^Loading [\w ]+\.{3}$/u, messages.busyLoading],
	[/^Saving and restarting the MCP servers of (.+?)(?:\.{3})?$/u, messages.busyRestarting],
	[/^Switching to (.+?)\.{3}$/u, messages.busySwitching],
];

/** When Antigravity CLI runs each kind of hook. */
const MOMENTS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['After each LLM invocation', messages.hookAfterModel],
	['After tool execution', messages.hookAfterTool],
	['Before each LLM invocation', messages.hookBeforeModel],
	['Before tool execution', messages.hookBeforeTool],
	['When a session starts', messages.hookSession],
	['When agent tries to exit', messages.hookStop],
]);

/** What Antigravity CLI's pages can do, by its words in lower case. */
const ACTIONS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['add', messages.add],
	['add rule', messages.addRule],
	['approve', messages.approve],
	['approve all', messages.approveAll],
	['back', messages.back],
	['complete path', messages.completePath],
	['configure mcp servers...', messages.setupOpen],
	['confirm', messages.confirm],
	['confirm uninstall', messages.uninstall],
	['continue', messages.continueOn],
	['create', messages.create],
	['delete', messages.delete],
	['delete rule', messages.deleteRule],
	['disable', messages.disable],
	['done', messages.finish],
	['edit', messages.edit],
	['edit rule', messages.editRule],
	['enable', messages.enable],
	['install', messages.install],
	['install plugin', messages.install],
	['keep editing', messages.keepEditing],
	['kill active subagent', messages.killTask],
	['kill task', messages.killTask],
	['next', messages.nextStep],
	['preview', messages.preview],
	['previous', messages.previousStep],
	['reject', messages.reject],
	['remove task from list', messages.removeTask],
	['rewind', messages.goBackHere],
	['restart', messages.restart],
	['retry', messages.retry],
	['save', messages.save],
	['save & continue', messages.saveContinue],
	['select', messages.select],
	['submit', messages.submit],
	['submit feedback', messages.submit],
	['switch field', messages.nextField],
	['switch to project', messages.switchToProject],
	['toggle', messages.toggle],
	['toggle enable', messages.toggle],
	['uninstall', messages.uninstall],
	['update', messages.update],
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
	['Other', messages.tabOtherApps],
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

/** The choices of the pages Antigravity CLI starts with, by its words. */
const CHOICES: readonly (readonly [RegExp, MessageDescriptor])[] = [
	[/^(?:\d+\. )?Continue with Google$/u, messages.signInGoogle],
	[/^(?:\d+\. )?Continue with Google Cloud$/u, messages.signInCloud],
	[/^(?:\d+\. )?Open Browser Again$/u, messages.signInAgain],
	[/^(?:\d+\. )?Other sign-in options$/u, messages.signInMore],
	[/^(?:\d+\. )?Use advanced SSO config$/u, messages.signInSsoConfig],
	[/^(?:\d+\. )?Use enterprise SSO$/u, messages.signInSso],
	[/^Import extensions from Gemini CLI \((\d+) found: (.+)\)$/u, messages.firstRunImport],
	[/^self$/u, agentConversationMessages.subagentUntitled],
	[/^Yes, I agree to help improve Antigravity CLI by allowing$/u, messages.termsData],
];

/** The pages on the web that Antigravity CLI's pages point to, by its names for them. */
const LINKS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['Privacy Policy', messages.linkPrivacy],
	['Terms of Service', messages.linkTerms],
]);

/** What the box of a form is for, and what stands in it while it is empty. */
interface FieldWords {
	readonly label: MessageDescriptor;
	readonly placeholder: MessageDescriptor | null;
}

/** The boxes of Antigravity CLI's forms, by what it calls them. */
const FIELDS: ReadonlyMap<string, FieldWords> = new Map([
	['Command', { label: messages.factCommand, placeholder: null }],
	['Enter a permission rule', { label: messages.fieldRule, placeholder: null }],
	['Folders', { label: messages.fieldProjectFolder, placeholder: messages.fieldFolderPath }],
	[
		'Install from local directory',
		{ label: messages.fieldFolder, placeholder: messages.fieldFolderPath },
	],
	['Name', { label: messages.tabName, placeholder: null }],
	['Project Name', { label: messages.fieldProject, placeholder: null }],
]);
/** How each of Antigravity CLI's pages to sign in on calls the box for the code the web page gives. */
const CODE = /\bauthorization code\b|\bcode displayed in the browser\b/u;

const FACTS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['Agent responses', messages.usageAnswers],
	['Agents', messages.factAgents],
	['Command', messages.factCommand],
	['Components', messages.factComponents],
	['Description', messages.factDescription],
	['Duration', messages.factDuration],
	['Format', messages.factFormat],
	['Free space', messages.usageFree],
	['Global', messages.scopeGlobal],
	['Hooks', messages.titleHooks],
	['MCP', messages.titleMcp],
	['MCP tools', messages.usageMcpTools],
	['Marketplace', messages.factMarketplace],
	['Notice', messages.factNotice],
	['Path', messages.factPath],
	['Rules', messages.factRules],
	['Shared', messages.scopeSharedAll],
	['Skills', messages.usageSkills],
	['Started', messages.factStarted],
	['Status', messages.factStatus],
	['Subagents', messages.usageSubagents],
	['System messages', messages.usageSystemMessages],
	['System prompt', messages.usageSystemPrompt],
	['System tools', messages.usageTools],
	['Tool calls', messages.usageToolCalls],
	['Tools', messages.factTools],
	['User messages', messages.usageMessages],
	['Version', messages.factVersion],
	['Workspace', messages.scopeProject],
]);

/** The kinds of things a plugin brings, as the marketplace lists them. */
const COMPONENTS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['agents', messages.factAgents],
	['hooks', messages.titleHooks],
	['mcp', messages.titleMcp],
	['rules', messages.factRules],
	['skills', messages.usageSkills],
]);

const STATES: ReadonlyMap<string, MessageDescriptor> = new Map([
	['cancelled', messages.stateStopped],
	['completed', messages.stateFinished],
	['done', messages.stateFinished],
	['failed', messages.stateFailed],
	// A subagent just stopped, before the page counts how long it worked.
	['Killed', messages.stateStopped],
	['running', messages.stateRunning],
]);

/** Whether the title of a page is what its Agent says as a person signs in: that page has no other. */
export function saysSignIn(title: string): boolean {
	return SIGN_IN_TEXTS.some(([said]) => said.test(title));
}

function titleWords(title: string): MessageDescriptor | null {
	if (saysSignIn(title)) return messages.titleSignIn;
	return TITLES.find(([page]) => page.test(title))?.[1] ?? null;
}

/** Where permission rules apply in Orchbee's words; null for a text that does not say. */
function scopeText(intl: IntlShape, text: string): string | null {
	const scope = SCOPE.exec(text);
	if (scope === null) return null;
	const [, app] = scope;
	if (app !== undefined) return intl.formatMessage(messages.scopeShared, { app });
	return intl.formatMessage(text === 'Global' ? messages.scopeGlobal : messages.scopeProject);
}

/**
 * The title of a page in Orchbee's words, which may name the Agent, or else as the Agent has it: for
 * the page of one `subagent` that one's name.
 */
export function titleText(
	intl: IntlShape,
	title: string,
	agent: string,
	subagent: boolean,
): string {
	const [, page = '', scope = '', , list = ''] = RULES.exec(title) ?? [];
	const rules = RULE_TITLES.get(page);
	const words = rules ?? titleWords(title);
	if (words === null) {
		const name = subagent ? subagentName(title) : title;
		if (name === null) return intl.formatMessage(agentConversationMessages.subagentUntitled);
		return withoutDirectionControls(name === '' ? agent : name);
	}
	const kind = TABS.get(list);
	return intl.formatMessage(words, {
		agent,
		list: kind === undefined ? list : intl.formatMessage(kind),
		name: withoutDirectionControls(NAMED.exec(title)?.[1] ?? ''),
		scope: scopeText(intl, scope) ?? scope,
	});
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

/** What the person decided about files, as the conversation says it where they did. */
function decisionsText(intl: IntlShape, decisions: readonly FileDecision[]): string {
	const { recordPlanApprovedNamed, recordPlanRejectedNamed } = agentConversationRequestsMessages;
	return decisions
		.map(({ approved, name }) =>
			intl.formatMessage(approved ? recordPlanApprovedNamed : recordPlanRejectedNamed, {
				name: withoutDirectionControls(name),
			}),
		)
		.join(' · ');
}

/**
 * What a choice of the page `title` says: a message of the person's in their own words, and anything
 * else in Orchbee's where it has some.
 */
export function choiceText(
	intl: IntlShape,
	title: string,
	{ message, text }: Pick<PageChoice, 'message' | 'text'>,
): string {
	const said = withoutDirectionControls(text);
	if (message !== null) {
		return message.decisions.length === 0 ? said : decisionsText(intl, message.decisions);
	}
	if (title === SCOPES) return scopeText(intl, text) ?? said;
	for (const [choice, words] of CHOICES) {
		const found = choice.exec(text);
		if (found === null) continue;
		const [, count = '0', names = ''] = found;
		return intl.formatMessage(words, { count: Number(count), names });
	}
	return said;
}

/** The titles of some rows of a page, without where the skills under them are kept. */
const HEADINGS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['Agent Backgrounded', messages.tasksOfAgent],
	['Artifact files', messages.usageFiles],
	['Available Agents', messages.agentsToUse],
	['Global skills', messages.scopeGlobal],
	['Select login method:', messages.signInWays],
	['Shared skills', messages.scopeSharedAll],
	['User Backgrounded', messages.tasksOfPerson],
	['Workspace skills', messages.scopeProject],
]);

/** The name of a page on the web in Orchbee's words; null where it has none. */
export function linkWords(label: string): MessageDescriptor | null {
	return LINKS.get(label) ?? null;
}

/** What the title of some rows says in Orchbee's words; null where it has none. */
export function headingWords(text: string): MessageDescriptor | null {
	if (text.endsWith(' · Built-in')) return messages.builtIn;
	const [name = text] = text.split(/ · | {2}\(active: /u, 1);
	return HEADINGS.get(name) ?? MOMENTS.get(name) ?? null;
}

/** What the box of a form is for in Orchbee's words; null where it has none. */
export function fieldWords(hint: string): FieldWords | null {
	const code = CODE.test(hint) ? { label: messages.fieldCode, placeholder: null } : null;
	return FIELDS.get(hint) ?? code;
}

/** What the first of `table` that fits a line of a page says; null for none. */
function tableText(
	intl: IntlShape,
	line: string,
	table: readonly (readonly [RegExp, MessageDescriptor])[],
): string | null {
	const text = line.trim();
	for (const [said, words] of table) {
		const found = said.exec(text);
		if (found === null) continue;
		const named = withoutDirectionControls(found[1] ?? '');
		return intl.formatMessage(words, { amount: named, app: named, name: named });
	}
	return null;
}

/** What a line of a page says in Orchbee's words; null where it has none. */
export function lineText(intl: IntlShape, line: string): string | null {
	return tableText(intl, line, TEXTS);
}

/** What the Agent is busy with, by a line of its page; null for a line that says no such thing. */
export function busyText(intl: IntlShape, line: string): string | null {
	return tableText(intl, line, BUSY);
}

/** Whether a line of a page says what the Agent is busy with. */
export function saysBusy(line: string): boolean {
	return BUSY.some(([said]) => said.test(line.trim()));
}

/**
 * A view of a page: its name in Orchbee's words, or null for none, and how much it holds. `agent`
 * itself is the name of the one with its own conversations.
 */
export function tabWords(
	label: string,
	agent: string,
): {
	readonly name: string;
	readonly words: MessageDescriptor | null;
	readonly count: string | null;
} {
	const [, name = label, count = null] = /^(.*?)(?: \((\d+)\))?$/u.exec(label) ?? [];
	return { count, name: name === 'CLI' ? agent : name, words: TABS.get(name) ?? null };
}

/** The name of a fact in Orchbee's words; null where it has none. */
export function factWords(label: string): MessageDescriptor | null {
	return FACTS.get(label) ?? null;
}

const MARKS: Readonly<Record<NonNullable<PageChoice['state']>, MessageDescriptor>> = {
	approved: messages.reviewed,
	down: messages.stateFailed,
	installed: messages.tabInstalled,
	off: messages.stateOff,
	rejected: messages.turnedDown,
	starting: messages.stateStarting,
	up: messages.stateRunning,
};

/** What the mark before a choice says of it. */
export function markWords(state: NonNullable<PageChoice['state']>): MessageDescriptor {
	return MARKS[state];
}

/** How a background task stands in Orchbee's words, as a page writes it; null for anything else. */
function stateText(intl: IntlShape, value: string): string | null {
	const [, name = '', code = '0'] = /^(?:● )?(\w+)(?: \(exit (-?\d+)\))?$/u.exec(value) ?? [];
	const words = STATES.get(name);
	if (words === undefined) return null;
	return code === '0'
		? intl.formatMessage(words)
		: intl.formatMessage(agentConversationMessages.statusExitCode, { code });
}

/** One of a plugin's MCP servers, and what it still needs before it can start. */
const PLUGIN_SERVER = /^(\S+)\s+(?:✓ configured|⚠ needs (.+))$/u;

function pluginServerText(intl: IntlShape, said: string): string {
	const [, server, names] = PLUGIN_SERVER.exec(said) ?? [];
	if (server === undefined) return said;
	return names === undefined ? server : intl.formatMessage(messages.setupLacks, { names, server });
}

/** How long something took, by what Antigravity CLI writes; null for a text that does not say. */
function durationText(intl: IntlShape, text: string): string | null {
	const time = /^(?:(\d+)h)?(?:(\d+)m)?([\d.]+)s$/u.exec(text);
	if (time === null) return null;
	const [, hours = '0', minutes = '0', seconds] = time;
	return formatDuration(
		intl,
		((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000,
	);
}

/** What a fact says, in Orchbee's words where it has them. */
export function factText(intl: IntlShape, { label, value }: PageFact): string {
	switch (label) {
		case 'Components':
			return value
				.split(', ')
				.map((kind) => {
					const words = COMPONENTS.get(kind);
					return words === undefined ? kind : intl.formatMessage(words);
				})
				.join(' · ');
		case 'MCP':
			return value
				.split(' · ')
				.map((server) => pluginServerText(intl, server))
				.join(' · ');
		case 'Status':
			return stateText(intl, value) ?? value;
		case 'Duration':
			return durationText(intl, value) ?? value;
		case 'Tools':
			// The names of the tools a hook runs for, or else a pattern for them.
			return /^\w+(?:\|\w+)*$/u.test(value) ? value.split('|').join(' · ') : value;
		default:
			return value;
	}
}

/** How long ago something was, as the lists of the window say it. */
export function ageText(intl: IntlShape, { count, unit }: PageAge): string {
	return count === 0
		? intl.formatRelativeTime(0, unit, { numeric: 'auto' })
		: shortTime(count, unit);
}

/** What stands beside an earlier conversation, its folder first, or beside a folder of them. */
const CONVERSATION = /^(?:(.+) · )?(?:\d+ steps?|\[(\d+) convs?\]) · (.+)$/u;

/**
 * Where and when an earlier conversation was, or how many a folder has, without how many steps one
 * took; null for anything else.
 */
function conversationText(intl: IntlShape, value: string): string | null {
	const found = CONVERSATION.exec(value);
	if (found === null) return null;
	const [, folder, many, said = ''] = found;
	const age = pageAge(said);
	const words = [age === null ? withoutDirectionControls(said) : ageText(intl, age)];
	if (many !== undefined) {
		words.unshift(intl.formatMessage(messages.conversationsIn, { count: Number(many) }));
	}
	if (folder !== undefined) words.unshift(withoutDirectionControls(folder));
	return words.join(' · ');
}

/** What an MCP server offers, or why it does not run, and what comes with the Agent itself. */
const VALUES = /^(Tools: |error: |\(built-in\) )(.+)$/u;
/** What the title above such skills says already. */
const BUILT_IN = / · built-in$/u;
/** What a plugin lacks before it can be turned on, which stands before what it does. */
const LACKS = /^⚠ needs (setup|sign-in)(?: (.+))?$/u;

/** How many of the subagents that one message started are at work, and how many no longer are. */
const SUBAGENTS = /^\((?:(\d+) running)?(?:, )?(?:(\d+) done)?\)$/u;

function subagentsText(intl: IntlShape, value: string): string | null {
	const [, running = '0', done = '0'] = SUBAGENTS.exec(value) ?? [];
	const said: string[] = [];
	const { subagentCountRunning } = agentConversationMessages;
	if (running !== '0') said.push(intl.formatMessage(subagentCountRunning, { count: running }));
	if (done !== '0') said.push(intl.formatMessage(messages.agentsEnded, { count: done }));
	return said.length === 0 ? null : said.join(' · ');
}

/** What a subagent is at, cut where there is no room, or how it ended, and how long it worked. */
const SUBAGENT = /^(\S.*?) · (worked )?(\S+)$/u;
/** What one is at that waits for the person. */
const BLOCKED = /^(?:Blocked\b|Blo\w*\.{3}$)/u;

/**
 * How a subagent stands. What it does at the moment is in the conversation, and how long it has worked
 * so far is left out, as the page does not count on.
 */
function subagentText(intl: IntlShape, value: string): string | null {
	const [, said = '', worked, took = ''] = SUBAGENT.exec(value) ?? [];
	const duration = durationText(intl, took);
	if (duration === null) return null;
	const { foldWorked, subagentRunning, subagentWaiting } = agentConversationMessages;
	if (worked === undefined) {
		return intl.formatMessage(BLOCKED.test(said) ? subagentWaiting : subagentRunning);
	}
	// It counts no time for one that failed or was stopped.
	if (said.startsWith('E')) return intl.formatMessage(messages.stateFailed);
	if (said.startsWith('K')) return intl.formatMessage(messages.stateStopped);
	return `${intl.formatMessage(messages.stateFinished)} · ${intl.formatMessage(foldWorked, { duration })}`;
}

/** What stands beside a choice in Orchbee's words; null where it has none. */
export function valueText(intl: IntlShape, value: string): string | null {
	const moment = MOMENTS.get(value);
	if (moment !== undefined) return intl.formatMessage(moment);
	if (value === 'Default agent') return intl.formatMessage(messages.agentDefault);
	const [, lacked, about] = LACKS.exec(value) ?? [];
	if (lacked !== undefined) {
		const words = lacked === 'setup' ? messages.setupNeeded : messages.setupSignIn;
		return about === undefined
			? intl.formatMessage(words)
			: `${intl.formatMessage(words)} · ${withoutDirectionControls(about)}`;
	}
	const [, what, rest = ''] = VALUES.exec(value) ?? [];
	const said = withoutDirectionControls(rest);
	if (what === 'error: ') return said;
	if (what === 'Tools: ') return intl.formatMessage(messages.serverTools, { names: said });
	if (what !== undefined) return `${intl.formatMessage(messages.builtIn)} · ${said}`;
	if (BUILT_IN.test(value)) return value.replace(BUILT_IN, '');
	return (
		conversationText(intl, value) ??
		subagentsText(intl, value) ??
		subagentText(intl, value) ??
		stateText(intl, value)
	);
}
