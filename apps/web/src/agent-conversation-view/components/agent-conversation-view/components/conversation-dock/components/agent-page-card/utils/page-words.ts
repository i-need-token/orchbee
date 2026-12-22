import {
	agentConversationMessages,
	agentConversationPageMessages,
	agentConversationRequestsMessages,
	type IntlShape,
	type MessageDescriptor,
} from '@orchbee/i18n';

import type { AgentPage, AgentPageAsk } from '../../../../../../../../agent-conversation-model';
import {
	withoutDirectionControls,
	type FileDecision,
} from '../../../../../../../../agent-conversation-policy';
import { formatDuration } from '../../../../../utils/conversation-format';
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
	[/^Context Usage$/u, messages.titleContext],
	[/^Conversations$/u, messages.titleConversations],
	[/^Create New Agents$/u, messages.titleAgents],
	[/^Diff(?: \(.+\))?$/u, messages.titleDiff],
	[/^Hooks$/u, messages.titleHooks],
	[/^MCP(?: Servers)?$/u, messages.titleMcp],
	[/^Permission Config Editor$/u, messages.titlePermissions],
	[/^Plugins(?: \(.+\))?$/u, messages.titlePlugins],
	[/^Projects(?: \(.+\))?$/u, messages.titleProjects],
	[/^Projects › New Project$/u, messages.titleNewProject],
	[/^Projects › .+$/u, messages.titleEditProject],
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

/** The project a page changes, and how its last step went, which some pages say in their title. */
const PROJECT = /^Projects › (.+)$/u;
const TITLE_NOTE = /^(?:Plugins|Projects) \((.+)\)$/u;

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

/** What Antigravity CLI says from the moment a person chose how to sign in until they are. */
const SIGN_IN_TEXTS: readonly (readonly [RegExp, MessageDescriptor])[] = [
	[/^(?:Invalid authorization code|Invalid callback URL)\./u, messages.signInWrongCode],
	[/^(?:Open the URL below|Waiting for you to sign in) in your browser\b/u, messages.signInPage],
	[/^Authorization state mismatch\./u, messages.signInOldCode],
	[/^Cancelling sign-in\b/u, messages.signInCancelling],
	[/^Google sign-in was canceled or access was denied\b/u, messages.signInDenied],
	[/^Please enter the authorization code\.$/u, messages.signInNoCode],
	[/^Signing in\b/u, messages.signInGoing],
];

/** What Antigravity CLI's pages say in a line of their own, some of it only where they hold nothing. */
const TEXTS: readonly (readonly [RegExp, MessageDescriptor])[] = [
	...SIGN_IN_TEXTS,
	[/^AI coding agents are known to have certain security risks\b/u, messages.termsRisks],
	[/^Auto-compact at (\S+) tokens\b/u, messages.usageCompact],
	[/^Choose your color scheme:$/u, messages.firstRunBody],
	[/^Create New Agents$/u, messages.agentsAdd],
	[/^Create new skills$/u, messages.skillsAdd],
	[/^No (?:allow|ask|deny)list rules\.$/u, messages.emptyRules],
	[/^No artifacts$/u, messages.emptyReviews],
	[/^No background tasks\.$/u, messages.emptyTasks],
	[/^No conversations available\.$/u, messages.emptyConversations],
	[/^No (?:conversations matched|installed plugins match your search)\.$/u, messages.noMatch],
	[/^No hooks configured$/u, messages.emptyHooks],
	[/^No MCP servers configured\.$/u, messages.emptyMcp],
	[/^No plugins (?:connected|installed) yet\./u, messages.emptyPlugins],
	[/^No skills found\.$/u, messages.emptySkills],
	[/^Rules that apply only to this project\b/u, messages.scopeProjectAbout],
	[/^Rules that apply to all (.+) products$/u, messages.scopeSharedAbout],
	[/^Rules that apply to all products$/u, messages.scopeGlobalAbout],
];

/** When Antigravity CLI runs each kind of hook. */
const MOMENTS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['After each LLM invocation', messages.hookAfterModel],
	['After tool execution', messages.hookAfterTool],
	['Before each LLM invocation', messages.hookBeforeModel],
	['Before tool execution', messages.hookBeforeTool],
	['When agent tries to exit', messages.hookStop],
]);

/** How much a page holds, which it says beside its title. */
const COUNTS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['file(s) changed', messages.noteFiles],
	['hook type', messages.noteHooks],
	['hook types', messages.noteHooks],
	['skill', messages.noteSkills],
	['skills', messages.noteSkills],
]);

/** What Antigravity CLI's pages can do, by its words in lower case. */
const ACTIONS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['add', messages.add],
	['add rule', messages.addRule],
	['approve', messages.approve],
	['approve all', messages.approveAll],
	['complete path', messages.completePath],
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
	['kill active subagent', messages.killSubagent],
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
	['select', messages.select],
	['submit', messages.submit],
	['submit feedback', messages.submit],
	['switch field', messages.nextField],
	['switch to project', messages.switchToProject],
	['toggle', messages.toggle],
	['toggle enable', messages.toggle],
	['uninstall', messages.uninstall],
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
	[/^Yes, I agree to help improve Antigravity CLI by allowing$/u, messages.termsData],
];

/** The pages on the web that Antigravity CLI's pages point to, by its names for them. */
const LINKS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['Privacy Policy', messages.linkPrivacy],
	['Terms of Service', messages.linkTerms],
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

/** What Antigravity CLI asks before it uninstalls a plugin, which it names in the question. */
const UNINSTALL = /^Uninstall plugin "(.+)"\?$/u;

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
		'Discard changes?',
		{
			destructive: true,
			no: messages.keepEditing,
			question: messages.askDiscard,
			yes: messages.askDiscardYes,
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
	[
		'Uninstall plugin',
		{
			destructive: true,
			no: messages.askCancel,
			question: messages.askUninstall,
			yes: messages.uninstall,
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
/** How each of Antigravity CLI's pages to sign in on calls the box for the code the web page gives. */
const CODE = /\bauthorization code\b|\bcode displayed in the browser\b/u;

const FACTS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['Agent responses', messages.usageAnswers],
	['Command', messages.factCommand],
	['Description', messages.factDescription],
	['Duration', messages.factDuration],
	['Format', messages.factFormat],
	['Free space', messages.usageFree],
	['Global', messages.scopeGlobal],
	['MCP tools', messages.usageMcpTools],
	['Path', messages.factPath],
	['Shared', messages.scopeSharedAll],
	['Skills', messages.usageSkills],
	['Started', messages.factStarted],
	['Status', messages.factStatus],
	['Subagents', messages.usageSubagents],
	['System messages', messages.usageSystemMessages],
	['System prompt', messages.usageSystemPrompt],
	['System tools', messages.usageTools],
	['Tool calls', messages.usageToolCalls],
	['User messages', messages.usageMessages],
	['Workspace', messages.scopeProject],
]);

const STATES: ReadonlyMap<string, MessageDescriptor> = new Map([
	['cancelled', messages.stateStopped],
	['completed', messages.stateFinished],
	['done', messages.stateFinished],
	['failed', messages.stateFailed],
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

/** The title of a page in Orchbee's words, which may name the Agent; null where it has none. */
export function titleText(intl: IntlShape, title: string, agent: string): string | null {
	const [, page = '', scope = '', , list = ''] = RULES.exec(title) ?? [];
	const rules = RULE_TITLES.get(page);
	const words = rules ?? titleWords(title);
	if (words === null) return null;
	const kind = TABS.get(list);
	return intl.formatMessage(words, {
		agent,
		list: kind === undefined ? list : intl.formatMessage(kind),
		name: withoutDirectionControls(PROJECT.exec(title)?.[1] ?? ''),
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
	const [name = text] = text.split(' · ', 1);
	return HEADINGS.get(name) ?? null;
}

/** What a page asks and its answers in Orchbee's words; null where it has none. */
export function askWords(question: string): AskWords | null {
	return ASKS.get(UNINSTALL.test(question) ? 'Uninstall plugin' : question) ?? null;
}

/** The name of what a page asks about; null where it asks about itself. */
export function askedName({ about, question }: AgentPageAsk): string | null {
	const name = UNINSTALL.exec(question)?.[1] ?? about;
	return name === null ? null : withoutDirectionControls(name.replace(/^\[CURRENT\] /u, ''));
}

/** What the box of a form is for in Orchbee's words; null where it has none. */
export function fieldWords(hint: string): MessageDescriptor | null {
	return FIELDS.get(hint) ?? (CODE.test(hint) ? messages.fieldCode : null);
}

/** What a page says beside its title, or in it, of what it holds or how its last step went. */
export function noteOf({ note, title }: AgentPage): string | null {
	return note ?? TITLE_NOTE.exec(title)?.[1] ?? null;
}

/** What a page says beside its title in Orchbee's words; null where it has none. */
export function noteText(intl: IntlShape, note: string): string | null {
	if (note === 'Workspace and artifact files are left untouched.') {
		return intl.formatMessage(messages.noteRewind);
	}
	if (note === 'updating...') return intl.formatMessage(messages.noteUpdating);
	const [, went, about = ''] = /^(Created |Error: )(.+)$/u.exec(note) ?? [];
	const said = withoutDirectionControls(about);
	if (went === 'Created ') return intl.formatMessage(messages.noteCreated, { name: said });
	if (went === 'Error: ') return intl.formatMessage(messages.noteError, { said });
	const [, count = '', what = ''] = /^(\d+) (.+)$/u.exec(note) ?? [];
	const words = COUNTS.get(what);
	if (words === undefined) return lineText(intl, note);
	return intl.formatMessage(words, { count: Number(count) });
}

/** What a line of a page says in Orchbee's words; null where it has none. */
export function lineText(intl: IntlShape, line: string): string | null {
	const text = line.trim();
	for (const [said, words] of TEXTS) {
		const found = said.exec(text);
		if (found === null) continue;
		const [, named = ''] = found;
		return intl.formatMessage(words, { amount: named, app: named });
	}
	return null;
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

/** What a fact says, in Orchbee's words where it has them. */
export function factText(intl: IntlShape, { label, value }: PageFact): string {
	if (label === 'Status') return stateText(intl, value) ?? value;
	const time = label === 'Duration' ? /^(?:(\d+)h)?(?:(\d+)m)?([\d.]+)s$/u.exec(value) : null;
	if (time === null) return value;
	const [, hours = '0', minutes = '0', seconds] = time;
	return formatDuration(
		intl,
		((Number(hours) * 60 + Number(minutes)) * 60 + Number(seconds)) * 1000,
	);
}

/** How long ago something was, in words. */
export function ageText(intl: IntlShape, { count, unit }: PageAge): string {
	return intl.formatRelativeTime(-count, unit, { numeric: count === 0 ? 'auto' : 'always' });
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

/** What stands beside a choice in Orchbee's words; null where it has none. */
export function valueText(intl: IntlShape, value: string): string | null {
	const moment = MOMENTS.get(value);
	if (moment !== undefined) return intl.formatMessage(moment);
	if (value === 'Default agent') return intl.formatMessage(messages.agentDefault);
	const [, what, rest = ''] = VALUES.exec(value) ?? [];
	const said = withoutDirectionControls(rest);
	if (what === 'error: ') return said;
	if (what === 'Tools: ') return intl.formatMessage(messages.serverTools, { names: said });
	if (what !== undefined) return `${intl.formatMessage(messages.builtIn)} · ${said}`;
	if (BUILT_IN.test(value)) return value.replace(BUILT_IN, '');
	return conversationText(intl, value) ?? stateText(intl, value);
}
