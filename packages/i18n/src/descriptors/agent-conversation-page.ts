import { defineMessages } from 'react-intl';

import { enUSAgentConversationPageMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSAgentConversationPageMessages);

/**
 * A page of the Agent's own, such as its settings, as a card of the conversation shows it: its title,
 * what can be done there in Orchbee's words where it has them, and what stands in the input box's way.
 */
export const agentConversationPageMessages = defineMessages({
	add: message(
		'agentConversationPage.action.add',
		"Button on a page of the Agent's: adds what was typed, as a folder of a project.",
	),
	addAll: message(
		'agentConversationPage.add.all',
		"Row on a page of the Agent's that makes a hook run for every tool, rather than for those a pattern names.",
	),
	addFolder: message(
		'agentConversationPage.add.folder',
		"Row on a page of the Agent's that adds a folder to a project.",
	),
	addHook: message(
		'agentConversationPage.add.hook',
		"Row on a page of the Agent's that adds a hook: a command of the person's that the Agent runs at some moment.",
	),
	addMatcher: message(
		'agentConversationPage.add.matcher',
		"Row on a page of the Agent's that adds a matcher: a pattern that names the tools a hook runs for.",
	),
	addPlugin: message(
		'agentConversationPage.add.plugin',
		"Row on a page of the Agent's that installs a plugin from a folder on the disk.",
	),
	addProject: message(
		'agentConversationPage.add.project',
		"Row on a page of the Agent's that makes a project.",
	),
	addRule: message(
		'agentConversationPage.action.addRule',
		"Button on the Agent's permission page: starts a new rule.",
	),
	agentDefault: message(
		'agentConversationPage.agents.default',
		'Beside the Agent that works where the person chose none of their own.',
	),
	agentsAdd: message(
		'agentConversationPage.agents.add',
		'Line above the two paths where the Agent looks for agents the person defines.',
	),
	agentsEnded: message(
		'agentConversationPage.agents.ended',
		'Beside a message that started subagents: how many of them are done or were stopped.',
	),
	agentsToUse: message(
		'agentConversationPage.agents.toUse',
		'Title above the Agents the person can choose, below the subagents at work.',
	),
	approve: message(
		'agentConversationPage.action.approve',
		"Button on a page of the Agent's: approves the file, plan or request the row names.",
	),
	approveAll: message(
		'agentConversationPage.action.approveAll',
		"Button on the Agent's list of files that wait for review: approves all of them.",
	),
	askAbout: message(
		'agentConversationPage.ask.about',
		"A question of the Agent's, in its own words, about what {name} names, on a page of the Agent's.",
	),
	askCancel: message(
		'agentConversationPage.ask.cancel',
		"Answer to a question on a page of the Agent's that leaves everything as it is.",
	),
	askCancelProject: message(
		'agentConversationPage.ask.cancelProject',
		"Question on the Agent's page for a new project once the person leaves it before the project is made.",
	),
	askDelete: message(
		'agentConversationPage.ask.delete',
		"Question on a page of the Agent's once the person asks to delete what {name} names, as an earlier conversation.",
	),
	askDiscard: message(
		'agentConversationPage.ask.discard',
		"Question on a page of the Agent's once the person leaves it with changes that are not saved.",
	),
	askDiscardYes: message(
		'agentConversationPage.ask.discardYes',
		'Answer to askDiscard that leaves without the changes.',
	),
	askNo: message(
		'agentConversationPage.ask.no',
		"Answer to a question on a page of the Agent's that shows in the Agent's own words.",
	),
	askSubmitReview: message(
		'agentConversationPage.ask.submitReview',
		'Question on the list of files to review once the person decided on some and is about to leave it.',
	),
	askSubmitReviewNo: message(
		'agentConversationPage.ask.submitReviewNo',
		'Answer to askSubmitReview that forgets what was decided.',
	),
	askSubmitReviewYes: message(
		'agentConversationPage.ask.submitReviewYes',
		'Answer to askSubmitReview that tells the Agent what was decided.',
	),
	askSwitch: message(
		'agentConversationPage.ask.switch',
		"Question on the Agent's page of projects once the person chooses the one {name} names.",
	),
	askSwitchTo: message(
		'agentConversationPage.ask.switchTo',
		'Answer to askSwitch that goes to the project.',
	),
	askUninstall: message(
		'agentConversationPage.ask.uninstall',
		"Question on the Agent's page of plugins once the person asks to uninstall the one {name} names.",
	),
	askYes: message(
		'agentConversationPage.ask.yes',
		"Answer to a question on a page of the Agent's that shows in the Agent's own words.",
	),
	back: message(
		'agentConversationPage.back',
		"Accessible name and tooltip of the button that goes back to the page of the Agent's that opened this one.",
	),
	builtIn: message(
		'agentConversationPage.builtIn',
		'Title above the skills, or before what a plugin does, that come with the Agent itself.',
	),
	busyEnabling: message(
		'agentConversationPage.busy.enabling',
		"On a page of the Agent's while the plugin {name} turns on.",
	),
	busyLoading: message(
		'agentConversationPage.busy.loading',
		"In place of what a page of the Agent's holds, while the Agent reads that.",
	),
	busyRestarting: message(
		'agentConversationPage.busy.restarting',
		"On a page of the Agent's while the settings of the plugin {name} are saved.",
	),
	busySwitching: message(
		'agentConversationPage.busy.switching',
		"In place of the Agent's list of projects, once the person picked the one {name} names and until the Agent works there.",
	),
	close: message(
		'agentConversationPage.close',
		"Accessible name and tooltip of the button that closes the page of the Agent's that shows above the input box.",
	),
	completePath: message(
		'agentConversationPage.action.completePath',
		"Button beside a box for a folder on a page of the Agent's: completes the path typed so far from the disk.",
	),
	confirm: message(
		'agentConversationPage.action.confirm',
		"Button on a page of the Agent's: takes what was typed or chosen.",
	),
	continueOn: message(
		'agentConversationPage.action.continue',
		"Button on a page of the Agent's: goes on to the next step.",
	),
	conversationsIn: message(
		'agentConversationPage.conversationsIn',
		'Beside a folder in the list of earlier conversations: how many of them were in it.',
	),
	copyAddress: message(
		'agentConversationPage.link.copy',
		'Button beside link.openSite: copies the address, to open it in another browser.',
	),
	create: message(
		'agentConversationPage.action.create',
		"Button on a page of the Agent's: creates what the page describes, as a project.",
	),
	current: message(
		'agentConversationPage.current',
		'The last row of the list of messages the conversation can go back to: the end of the conversation, as it is.',
	),
	delete: message(
		'agentConversationPage.action.delete',
		"Button on a row of a page of the Agent's: deletes what the row names.",
	),
	deleteRule: message(
		'agentConversationPage.action.deleteRule',
		"Button on a rule of the Agent's permissions: deletes it.",
	),
	disable: message(
		'agentConversationPage.action.disable',
		"Button below an MCP server on a page of the Agent's: turns it off.",
	),
	discard: message(
		'agentConversationPage.action.discard',
		'Answer to askCancelProject that leaves without the project.',
	),
	edit: message(
		'agentConversationPage.action.edit',
		"Button below a project on a page of the Agent's: opens its name and its folders.",
	),
	editRule: message(
		'agentConversationPage.action.editRule',
		"Button on a rule of the Agent's permissions: changes it.",
	),
	emptyConversations: message(
		'agentConversationPage.empty.conversations',
		"Text of a page of the Agent's that lists earlier conversations and holds none.",
	),
	emptyHooks: message(
		'agentConversationPage.empty.hooks',
		"Text of a page of the Agent's that lists its hooks, programs it runs at certain moments, and holds none.",
	),
	emptyMcp: message(
		'agentConversationPage.empty.mcp',
		"Text of a page of the Agent's that lists its MCP servers and holds none.",
	),
	emptyPlugins: message(
		'agentConversationPage.empty.plugins',
		"Text of a page of the Agent's that lists its plugins and holds none.",
	),
	emptyReviews: message(
		'agentConversationPage.empty.reviews',
		"Text of a page of the Agent's that lists files for the person to review and holds none.",
	),
	emptyRules: message(
		'agentConversationPage.empty.rules',
		"Text of a page of the Agent's that lists its permission rules of one kind and holds none.",
	),
	emptySkills: message(
		'agentConversationPage.empty.skills',
		"Text of a page of the Agent's that lists its skills and holds none.",
	),
	emptyTasks: message(
		'agentConversationPage.empty.tasks',
		"Text of a page of the Agent's that lists its background tasks and holds none.",
	),
	enable: message(
		'agentConversationPage.action.enable',
		"Button below an MCP server on a page of the Agent's: turns it on.",
	),
	factAgents: message(
		'agentConversationPage.fact.agents',
		"Name of a fact on the Agent's page of plugins: the agents a plugin brings.",
	),
	factCommand: message(
		'agentConversationPage.fact.command',
		"Name of a fact about a background task on a page of the Agent's: the command it runs.",
	),
	factComponents: message(
		'agentConversationPage.fact.components',
		"Name of a fact on the Agent's page of plugins: what kinds of things a plugin brings, as skills and MCP servers.",
	),
	factDescription: message(
		'agentConversationPage.fact.description',
		"Name of a fact about a plugin on a page of the Agent's: what it is for.",
	),
	factDuration: message(
		'agentConversationPage.fact.duration',
		"Name of a fact about a background task that ended, on a page of the Agent's: how long it ran. Beside factStarted.",
	),
	factFormat: message(
		'agentConversationPage.fact.format',
		'Name before how a permission rule is written, as action(target).',
	),
	factMarketplace: message(
		'agentConversationPage.fact.marketplace',
		"Name of a fact on the Agent's page of plugins: the marketplace a plugin comes from.",
	),
	factNotice: message(
		'agentConversationPage.fact.notice',
		"Name of a fact on the Agent's page of plugins: a legal notice about a plugin, in the words of who runs the marketplace.",
	),
	factPath: message(
		'agentConversationPage.fact.path',
		"Name of a fact about a plugin on a page of the Agent's: the folder it is in.",
	),
	factRules: message(
		'agentConversationPage.fact.rules',
		"Name of a fact on the Agent's page of plugins: the rules a plugin brings for the Agent.",
	),
	factStarted: message(
		'agentConversationPage.fact.started',
		"Name of a fact about a background task on a page of the Agent's: when it started.",
	),
	factStatus: message(
		'agentConversationPage.fact.status',
		"Name of a fact about a background task on a page of the Agent's: whether it runs.",
	),
	factTools: message(
		'agentConversationPage.fact.tools',
		"Name of a fact about a hook on a page of the Agent's: the tools it runs for.",
	),
	factVersion: message(
		'agentConversationPage.fact.version',
		"Name of a fact on the Agent's page of plugins: the version of a plugin.",
	),
	failed: message(
		'agentConversationPage.failed',
		"On a page of the Agent's: what the person just did there was not done; {reason} says why.",
	),
	failedPlain: message('agentConversationPage.failed.plain', 'As failed, where nothing says why.'),
	field: message(
		'agentConversationPage.field',
		"Accessible name of a box on a page of the Agent's that has no name of its own.",
	),
	fieldCode: message(
		'agentConversationPage.field.code',
		"Label of the box on the Agent's page to sign in for the code that the web page shows once the person signed in there.",
	),
	fieldFolder: message(
		'agentConversationPage.field.folder',
		"Name of a box on a page of the Agent's that takes the folder of a plugin to install.",
	),
	fieldFolderPath: message(
		'agentConversationPage.field.folderPath',
		"In an empty box on a page of the Agent's that takes a folder: what to type there.",
	),
	fieldProject: message(
		'agentConversationPage.field.project',
		"Name of a box on a page of the Agent's that takes what a project is called.",
	),
	fieldProjectFolder: message(
		'agentConversationPage.field.projectFolder',
		"Name of a box on a page of the Agent's that takes another folder for a project.",
	),
	fieldRule: message(
		'agentConversationPage.field.rule',
		"Name of a box on a page of the Agent's that takes a permission rule, with an example in the form the Agent reads.",
	),
	filter: message(
		'agentConversationPage.filter',
		"Placeholder and accessible name of the box that narrows the rows shown of a page of the Agent's.",
	),
	finish: message(
		'agentConversationPage.action.finish',
		'Button that ends the last of several pages the Agent shows one after another, with what the person chose on them.',
	),
	firstRunBody: message(
		'agentConversationPage.firstRun.body',
		'On the page of title.firstRun, above the button that goes on to those questions.',
	),
	firstRunImport: message(
		'agentConversationPage.firstRun.import',
		'Choice to tick on the page of title.firstRun, where another Agent of the same maker is set up on this computer: takes over what the person installed for it. names lists them.',
	),
	formHeld: message(
		'agentConversationPage.form.held',
		"Below an empty field of a form of the Agent's which holds something the Agent does not show.",
	),
	formHeldPart: message(
		'agentConversationPage.form.heldPart',
		"Below an empty field of a form of the Agent's which already holds something, of which the Agent shows {text}: all of it, or only a part.",
	),
	formMissing: message(
		'agentConversationPage.form.missing',
		"Below a field of a form of the Agent's that the person left empty, once they tried to go on.",
	),
	goBackChatOnly: message(
		'agentConversationPage.goBack.chatOnly',
		'Button under the question whether to go back to an earlier message: only the conversation goes back, and files stay as they are. Beside goBackWithFiles.',
	),
	goBackFailed: message(
		'agentConversationPage.goBack.failed',
		'Says in the question about going back to a message that it did not work, where nothing tells why.',
	),
	goBackHere: message(
		'agentConversationPage.action.goBackHere',
		"Button on one of the person's earlier messages, on the Agent's page to go back to one: goes back there, and the message returns to the input box.",
	),
	goBackWithFiles: message(
		'agentConversationPage.goBack.withFiles',
		'Button under the question whether to go back to an earlier message: the files named above it change back too. Beside goBackChatOnly.',
	),
	goingBack: message(
		'agentConversationPage.goBack.going',
		'Button that goes back to before a message, while the Agent does it.',
	),
	hookAfterModel: message('agentConversationPage.hook.afterModel', 'When one kind of hook runs.'),
	hookAfterTool: message('agentConversationPage.hook.afterTool', 'When one kind of hook runs.'),
	hookBeforeModel: message('agentConversationPage.hook.beforeModel', 'When one kind of hook runs.'),
	hookBeforeTool: message('agentConversationPage.hook.beforeTool', 'When one kind of hook runs.'),
	hookSession: message('agentConversationPage.hook.session', 'When one kind of hook runs.'),
	hookStop: message('agentConversationPage.hook.stop', 'When one kind of hook runs.'),
	hooksPermissions: message(
		'agentConversationPage.hooks.permissions',
		"On the Agent's page that adds a hook, under its boxes.",
	),
	hooksUnread: message(
		'agentConversationPage.hooks.unread',
		'In place of the hooks of a plugin, under hooksWarning, where the Agent could not read them.',
	),
	hooksWarning: message(
		'agentConversationPage.hooks.warning',
		"On the Agent's page that shows what the hooks of a plugin run, under titleHooksReview and above the hooks, before the person installs, updates or turns on the plugin.",
	),
	install: message(
		'agentConversationPage.action.install',
		"Button on a plugin on a page of the Agent's: installs it.",
	),
	keepEditing: message(
		'agentConversationPage.action.keepEditing',
		"Button on a page of the Agent's that asks whether to drop what was typed: goes on with it.",
	),
	killTask: message(
		'agentConversationPage.action.killTask',
		"Button on a command that runs in the background, or on a subagent at work, on the Agent's list of them: stops it.",
	),
	label: message(
		'agentConversationPage.label',
		"Accessible name of the card that shows a page of the Agent's; {title} is the page's title.",
	),
	linkPrivacy: message(
		'agentConversationPage.link.privacy',
		"Link on the page of title.terms to the privacy policy of the Agent's maker on the web.",
	),
	linkTerms: message(
		'agentConversationPage.link.terms',
		"Link on the page of title.terms to the Agent's terms of service on the web.",
	),
	messageChanged: message(
		'agentConversationPage.message.changed',
		"In the Agent's list of the person's messages to go back to, under one: how many files the Agent changed for it, with the lines added and removed.",
	),
	messageCleared: message(
		'agentConversationPage.message.cleared',
		"In the Agent's list of the person's messages to go back to, under one the Agent no longer keeps enough of.",
	),
	more: message(
		'agentConversationPage.more',
		"Row of a long list on a page of the Agent's that shows the rest of its part.",
	),
	nextField: message(
		'agentConversationPage.action.nextField',
		"Button on a form of the Agent's that shows one box at a time: goes to the next box.",
	),
	nextRows: message(
		'agentConversationPage.rows.next',
		"Button that turns to the next rows of a long page of the Agent's.",
	),
	nextStep: message(
		'agentConversationPage.action.next',
		'Button that goes on to the next of several pages the Agent shows one after another.',
	),
	noMatch: message(
		'agentConversationPage.noMatch',
		"In place of the rows of a page of the Agent's once the filter leaves none.",
	),
	noteBroken: message(
		'agentConversationPage.note.broken',
		"Beside the title of the Agent's page of plugins. {said} is what the Agent says of the error in the file.",
	),
	noteCreated: message(
		'agentConversationPage.note.created',
		'Beside the title of the list of projects once the one {name} names was made.',
	),
	noteError: message(
		'agentConversationPage.note.error',
		"Beside the title of a page of the Agent's. {said} is the Agent's own sentence on what failed, as a plugin it could not install.",
	),
	noteFiles: message(
		'agentConversationPage.note.files',
		'How many files a page of changes lists, beside its title.',
	),
	noteFork: message(
		'agentConversationPage.note.fork',
		"Beside the title of the Agent's page of agents, once the person picked another one than the conversation's.",
	),
	noteFound: message(
		'agentConversationPage.note.found',
		'Under the box that takes the folder of a plugin: the folder holds the one {name} names.',
	),
	noteHooks: message(
		'agentConversationPage.note.hooks',
		'How many kinds of hooks a page lists, beside its title, which is Hooks.',
	),
	noteInUse: message(
		'agentConversationPage.note.inUse',
		"On the page of the Agent's plugins where it could not remove, update or install one because another process holds its files.",
	),
	noteInstalled: message(
		'agentConversationPage.note.installed',
		'Under the box that takes the folder of a plugin: the folder holds one the Agent has already.',
	),
	noteNoAccess: message(
		'agentConversationPage.note.noAccess',
		"Under a box on a page of the Agent's that takes a folder, where the computer refuses the path.",
	),
	noteNoFolder: message(
		'agentConversationPage.note.noFolder',
		"Under a box on a page of the Agent's that takes a folder, where nothing has that path.",
	),
	noteNoName: message(
		'agentConversationPage.note.noName',
		'Under the empty box for the name of a project, once the person tried to go on.',
	),
	noteNoPlugin: message(
		'agentConversationPage.note.noPlugin',
		'Under the box that takes the folder of a plugin, where that holds none or does not exist.',
	),
	noteNotFolder: message(
		'agentConversationPage.note.notFolder',
		"Under a box on a page of the Agent's that takes a folder, where the path is that of a file.",
	),
	noteRewind: message(
		'agentConversationPage.note.rewind',
		"Beside the title of the Agent's page to go back to an earlier message.",
	),
	noteSaved: message(
		'agentConversationPage.note.saved',
		"Beside the title of the Agent's page of plugins, once the person changed the settings of the one {name} names.",
	),
	noteServer: message(
		'agentConversationPage.note.server',
		'Beside the title of the page that sets up a plugin with several MCP servers, one after another.',
	),
	noteSkills: message(
		'agentConversationPage.note.skills',
		'How many skills a page lists, beside its title, which is Skills.',
	),
	noteStored: message(
		'agentConversationPage.note.stored',
		"Beside the title of a page of the Agent's once it saved {name}, as an agent the person defined.",
	),
	noteUpdated: message(
		'agentConversationPage.note.updated',
		"Beside the title of the Agent's page of plugins, once the one {name} names was installed again from its folder.",
	),
	noteUpdating: message(
		'agentConversationPage.note.updating',
		"Beside the title of the Agent's page of plugins while it installs or updates one.",
	),
	openSite: message(
		'agentConversationPage.link.openSite',
		'Link to a page on the web that the Agent asks the person to open, such as the one to sign in on; host is its site, such as accounts.google.com.',
	),
	pluginsOfOthers: message(
		'agentConversationPage.pluginsOfOthers',
		"Google's notice below the plugins of its marketplace, above a link.privacy; the English is Google's own wording.",
	),
	preview: message(
		'agentConversationPage.action.preview',
		'Button on a file that waits for review: shows it.',
	),
	previousRows: message(
		'agentConversationPage.rows.previous',
		"Button that turns to the rows before those shown of a long page of the Agent's.",
	),
	previousStep: message(
		'agentConversationPage.action.previous',
		'Button that goes back to the one before of several pages the Agent shows one after another.',
	),
	reject: message(
		'agentConversationPage.action.reject',
		"Button on a page of the Agent's: turns down the file, plan or request the row names.",
	),
	removeTask: message(
		'agentConversationPage.action.removeTask',
		"Button on a background command on the Agent's list of them: takes it off the list.",
	),
	restart: message(
		'agentConversationPage.action.restart',
		"Button below an MCP server on a page of the Agent's: restarts it.",
	),
	retry: message(
		'agentConversationPage.action.retry',
		'Button on a page of the Agent that says something failed, such as signing in: tries it again.',
	),
	reviewed: message(
		'agentConversationPage.reviewed',
		"Beside a file on the Agent's list of files to review: the person approved it.",
	),
	reviews: message(
		'agentConversationPage.reviews',
		'Line above the input box: the Agent wrote files, as plans, that it would have the person look at.',
	),
	reviewsFailed: message(
		'agentConversationPage.reviews.failed',
		'Above the input box, once the button of reviews did nothing; the reason follows it where there is one.',
	),
	reviewsOpen: message(
		'agentConversationPage.reviews.open',
		'Button on the line that says files wait for review: shows them.',
	),
	rewindAlone: message(
		'agentConversationPage.rewind.alone',
		'Says what going back to before a message of the person’s takes away, where the conversation names no file that changes back.',
	),
	rewindCommands: message(
		'agentConversationPage.rewind.commands',
		'Under the question whether to go back to an earlier message, where the Agent ran commands since then.',
	),
	rewindDeletes: message(
		'agentConversationPage.rewind.deletes',
		'Beside a file the Agent created since the message the conversation goes back to.',
	),
	rewindFiles: message(
		'agentConversationPage.rewind.files',
		'Under the question whether to go back to an earlier message, above the files that can change back, which the person decides with one of two buttons.',
	),
	rewindPastFork: message(
		'agentConversationPage.rewind.pastFork',
		'Under the question whether to go back to an earlier message, in a copy of another conversation, where the message is from before the copy was made: the Agent cannot change files back then.',
	),
	rewindQuestion: message(
		'agentConversationPage.rewind.question',
		'Asked once the person chose an earlier message of theirs to go back to, after which the Agent changed files. The message stands under it.',
	),
	rewindRestores: message(
		'agentConversationPage.rewind.restores',
		'Beside a file the Agent deleted since the message the conversation goes back to.',
	),
	rewindSomeFiles: message(
		'agentConversationPage.rewind.someFiles',
		'Like rewindFiles, where it is not known which files those are.',
	),
	rows: message(
		'agentConversationPage.rows',
		"Which rows of a long page of the Agent's show, between the buttons that turn to the others.",
	),
	save: message(
		'agentConversationPage.action.save',
		"Button on a page of the Agent's: saves the choice.",
	),
	saveContinue: message(
		'agentConversationPage.saveContinue',
		"Button that saves a form of the Agent's and goes on to the next one.",
	),
	scopeGlobal: message(
		'agentConversationPage.scope.global',
		"Where a permission rule applies: in every project of the person, and in every product of the Agent's maker.",
	),
	scopeGlobalAbout: message(
		'agentConversationPage.scope.globalAbout',
		'What choosing the scope for all projects means.',
	),
	scopeProject: message(
		'agentConversationPage.scope.project',
		'Where a permission rule applies: only in the project of this conversation.',
	),
	scopeProjectAbout: message(
		'agentConversationPage.scope.projectAbout',
		'What choosing the scope for this project means.',
	),
	scopeShared: message(
		'agentConversationPage.scope.shared',
		"Where a permission rule applies: here and in {app}, the maker's other product, as Antigravity.",
	),
	scopeSharedAbout: message(
		'agentConversationPage.scope.sharedAbout',
		"What choosing the scope shared with {app}, the maker's other product, means.",
	),
	scopeSharedAll: message(
		'agentConversationPage.scope.sharedAll',
		"Where skills apply: in every product of the Agent's maker. Beside scopeProject and scopeGlobal.",
	),
	search: message(
		'agentConversationPage.search',
		"Placeholder and accessible name of the search box of a page of the Agent's.",
	),
	select: message(
		'agentConversationPage.action.select',
		"Button on a page of the Agent's: takes the marked row.",
	),
	serverTools: message(
		'agentConversationPage.server.tools',
		'Beside an MCP server that runs: the names of the tools it offers.',
	),
	setupLacks: message(
		'agentConversationPage.setup.lacks',
		"One of a plugin's MCP servers in the list of them. {names} are the settings it still needs, in the plugin's words.",
	),
	setupNeeded: message(
		'agentConversationPage.setup.needed',
		'Beside the name of a plugin that is installed but lacks a setting it needs.',
	),
	setupOpen: message(
		'agentConversationPage.setup.open',
		'Button on an installed plugin: opens the page with the settings its MCP servers need.',
	),
	setupServer: message(
		'agentConversationPage.setup.server',
		'On the page that sets up a plugin, under its boxes.',
	),
	setupSignIn: message(
		'agentConversationPage.setup.signIn',
		'Beside the name of a plugin that is installed but whose service the person has not signed in to.',
	),
	signInAgain: message(
		'agentConversationPage.signIn.openAgain',
		"Choice on the Agent's page to sign in: opens the page on the web where the person signs in once more.",
	),
	signInCancelling: message(
		'agentConversationPage.signIn.canceling',
		"On the Agent's page to sign in, while the Agent gives up a sign-in the person canceled.",
	),
	signInCloud: message(
		'agentConversationPage.signIn.cloud',
		'Choice of how to sign in to the Agent: with a Google Cloud project.',
	),
	signInDenied: message(
		'agentConversationPage.signIn.denied',
		"On the Agent's page to sign in: the person canceled on the web page, or did not allow the Agent to use their account.",
	),
	signInGoing: message(
		'agentConversationPage.signIn.going',
		"On the Agent's page to sign in, while the Agent finishes signing in.",
	),
	signInGoogle: message(
		'agentConversationPage.signIn.google',
		'Choice on the page where the person signs in to the Agent.',
	),
	signInMore: message(
		'agentConversationPage.signIn.more',
		'Choice on the page that lists how to sign in to the Agent: shows more ways.',
	),
	signInNoCode: message(
		'agentConversationPage.signIn.noCode',
		"On the Agent's page to sign in, after the person sent an empty box.",
	),
	signInOldCode: message(
		'agentConversationPage.signIn.oldCode',
		"On the Agent's page to sign in, after the person sent a code from an earlier try.",
	),
	signInPage: message(
		'agentConversationPage.signIn.page',
		"On the Agent's page to sign in, above a link to the page on the web where the person signs in, which may have opened already.",
	),
	signInSso: message(
		'agentConversationPage.signIn.sso',
		'Choice on the page where the person signs in to the Agent.',
	),
	signInSsoConfig: message(
		'agentConversationPage.signIn.ssoConfig',
		'Choice of how to sign in to the Agent: single sign-on with settings the person types in.',
	),
	signInWays: message(
		'agentConversationPage.signIn.ways',
		'Title of the choices on the page where the person signs in to the Agent.',
	),
	signInWrongCode: message(
		'agentConversationPage.signIn.wrongCode',
		"On the Agent's page to sign in, after the person sent a code that is not valid.",
	),
	skillsAdd: message(
		'agentConversationPage.skills.add',
		'Line above the paths where the Agent looks for skills the person writes.',
	),
	stateFailed: message(
		'agentConversationPage.state.failed',
		"State of a background task on a page of the Agent's that ended with an error.",
	),
	stateFinished: message(
		'agentConversationPage.state.finished',
		"State of a background task on a page of the Agent's that ended by itself.",
	),
	stateOff: message(
		'agentConversationPage.state.off',
		'Beside an MCP server the person turned off.',
	),
	stateRunning: message(
		'agentConversationPage.state.running',
		"State of a background task on a page of the Agent's that runs.",
	),
	stateStarting: message(
		'agentConversationPage.state.starting',
		'Beside an MCP server that does not answer yet.',
	),
	stateStopped: message(
		'agentConversationPage.state.stopped',
		"State of a background task on a page of the Agent's that was stopped.",
	),
	subagentBody: message(
		'agentConversationPage.subagent.body',
		"In the card for a subagent's own page of the Agent's, which has nothing else to show there.",
	),
	submit: message(
		'agentConversationPage.action.submit',
		"Button on a page of the Agent's: sends what the page holds.",
	),
	switchToProject: message(
		'agentConversationPage.action.switchToProject',
		"Button below a project on a page of the Agent's: starts a new conversation there.",
	),
	tabAllChanges: message(
		'agentConversationPage.tab.allChanges',
		"Tab of the Agent's page of changed files: every change since the last commit.",
	),
	tabAllowed: message(
		'agentConversationPage.tab.allowed',
		"Tab of the Agent's permission rules: what it does without asking.",
	),
	tabAsked: message(
		'agentConversationPage.tab.asked',
		"Tab of the Agent's permission rules: what it always asks before.",
	),
	tabCommits: message(
		'agentConversationPage.tab.commits',
		"Tab of the Agent's page of changed files: the changes of each Git commit.",
	),
	tabDenied: message(
		'agentConversationPage.tab.denied',
		"Tab of the Agent's permission rules: what it never does.",
	),
	tabDiscover: message(
		'agentConversationPage.tab.discover',
		"Tab of the Agent's plugins: those that can be installed.",
	),
	tabFolders: message(
		'agentConversationPage.tab.folders',
		"Part of the Agent's page for a new project: the folders it works in.",
	),
	tabInstalled: message(
		'agentConversationPage.tab.installed',
		"Tab of the Agent's plugins: those that are installed.",
	),
	tabName: message(
		'agentConversationPage.tab.name',
		"Part of the Agent's page for a new project: what it is called.",
	),
	tabOtherApps: message(
		'agentConversationPage.tab.otherApps',
		"View of the list of earlier conversations: those of the Agent's other apps, as its desktop app.",
	),
	tabPerTurn: message(
		'agentConversationPage.tab.perTurn',
		"Tab of the Agent's page of changed files: the changes each of its turns made.",
	),
	tasksOfAgent: message(
		'agentConversationPage.tasks.ofAgent',
		'Title over the background tasks that the Agent sent to the background itself, on the page that lists them. Beside tasksOfPerson.',
	),
	tasksOfPerson: message(
		'agentConversationPage.tasks.ofPerson',
		'Title over the background tasks that the person sent to the background, on the page that lists them. Beside tasksOfAgent.',
	),
	termsData: message(
		'agentConversationPage.terms.data',
		"Choice to tick on the page of title.terms, above the Agent's own full wording of it, which is what the person agrees to.",
	),
	termsRisks: message(
		'agentConversationPage.terms.risks',
		'On the page of title.terms, what the Agent warns of before its first start.',
	),
	titleAddRule: message(
		'agentConversationPage.title.addRule',
		'Title of the form that adds a permission rule; {list} is what the rule does, as Allowed, and {scope} is where it applies, as This project.',
	),
	titleAgents: message(
		'agentConversationPage.title.agents',
		"Title of the Agent's page with its subagents and custom agents.",
	),
	titleChangelog: message(
		'agentConversationPage.title.changelog',
		"Title of the page with the Agent's release notes.",
	),
	titleContext: message(
		'agentConversationPage.title.context',
		'Title of the page that tells what fills the context of the conversation.',
	),
	titleConversations: message(
		'agentConversationPage.title.conversations',
		"Title of the Agent's page with its earlier conversations.",
	),
	titleDiff: message(
		'agentConversationPage.title.diff',
		"Title of the Agent's page with the changes to files.",
	),
	titleEditProject: message(
		'agentConversationPage.title.editProject',
		"Title of the Agent's page that changes the project {name} names.",
	),
	titleEditRule: message(
		'agentConversationPage.title.editRule',
		'Title of the form that changes a permission rule; {list} is what the rule does, as Allowed, and {scope} is where it applies, as This project.',
	),
	titleFeedback: message(
		'agentConversationPage.title.feedback',
		"Title of the page where the person writes feedback to the Agent's maker.",
	),
	titleFirstRun: message(
		'agentConversationPage.title.firstRun',
		"Title of the first of the pages the Agent shows where it starts for the first time; agent is the Agent's name.",
	),
	titleHelp: message('agentConversationPage.title.help', "Title of the Agent's help page."),
	titleHooks: message(
		'agentConversationPage.title.hooks',
		"Title of the page of the Agent's hooks, programs it runs at certain moments.",
	),
	titleHooksReview: message(
		'agentConversationPage.title.hooksReview',
		"Title of the Agent's page that shows what the hooks of the plugin {name} run, before the person installs it.",
	),
	titleMcp: message(
		'agentConversationPage.title.mcp',
		"Title of the Agent's page with its MCP servers.",
	),
	titleNewProject: message(
		'agentConversationPage.title.newProject',
		"Title of the Agent's page that creates a project.",
	),
	titlePermissions: message(
		'agentConversationPage.title.permissions',
		"Title of the Agent's page that asks which of its settings files to change the permission rules of.",
	),
	titlePlugins: message(
		'agentConversationPage.title.plugins',
		"Title of the Agent's page with its plugins.",
	),
	titleProjects: message(
		'agentConversationPage.title.projects',
		"Title of the Agent's page with its projects.",
	),
	titleReviews: message(
		'agentConversationPage.title.reviews',
		"Title of the Agent's list of files that wait for the person's review.",
	),
	titleRewind: message(
		'agentConversationPage.title.rewind',
		"Title of the page that lists the person's messages to go back to.",
	),
	titleRules: message(
		'agentConversationPage.title.rules',
		'Title of the page with the permission rules of one scope; {scope} is where they apply, as This project.',
	),
	titleSettings: message(
		'agentConversationPage.title.settings',
		"Title of the Agent's settings page.",
	),
	titleSetup: message(
		'agentConversationPage.title.setup',
		'Title of the page that asks for the settings the plugin {name} needs, as a key of its service.',
	),
	titleSignIn: message(
		'agentConversationPage.title.signIn',
		'Title of the page the Agent opens while the person is not signed in.',
	),
	titleSkills: message(
		'agentConversationPage.title.skills',
		"Title of the Agent's page with its skills.",
	),
	titleTask: message(
		'agentConversationPage.title.task',
		"Title of the Agent's page about one background command, with what it printed.",
	),
	titleTasks: message(
		'agentConversationPage.title.tasks',
		"Title of the Agent's page that lists its background commands.",
	),
	titleTerms: message(
		'agentConversationPage.title.terms',
		'Title of the page the Agent shows where it starts for the first time, with its terms and whether the person lets its maker use their data.',
	),
	toggle: message(
		'agentConversationPage.action.toggle',
		"Accessible name of the switch on a row of a page of the Agent's, and of a button that does the same.",
	),
	turnedDown: message(
		'agentConversationPage.turnedDown',
		"Beside a file on the Agent's list of files to review: the person turned it down.",
	),
	unconfirmed: message(
		'agentConversationPage.unconfirmed',
		"On a page of the Agent's: nothing showed whether what the person just did there was done.",
	),
	uninstall: message(
		'agentConversationPage.action.uninstall',
		"Button on a page of the Agent's: removes a plugin from the disk; also the answer to askUninstall that does so.",
	),
	unread: message(
		'agentConversationPage.unread',
		"Title of a card in the input box: the Agent shows a screen of its own that the conversation cannot read yet; agent is the Agent's name.",
	),
	unreadBody: message(
		'agentConversationPage.unread.body',
		'Under unread, over the rows of that screen, while the Agent rests: what to do about it, by the buttons below.',
	),
	unreadBodyUntold: message(
		'agentConversationPage.unread.bodyUntold',
		'As unread.body, where an older Orchbee in the background does not tell what the screen shows.',
	),
	unreadClose: message(
		'agentConversationPage.unread.close',
		'Button under unread: closes that screen.',
	),
	unreadReport: message(
		'agentConversationPage.unread.report',
		'Button under unread: copies a report with what the screen shows and opens the page of a new issue on GitHub in the browser, for the person to paste it there.',
	),
	unreadReported: message(
		'agentConversationPage.unread.reported',
		'Under unread, once unread.report was pressed: the report waits in the clipboard, and nothing of it was sent.',
	),
	unreadRequest: message(
		'agentConversationPage.unread.request',
		'Card above the input box: a subagent asks the person to allow something, in words too long for the conversation to read.',
	),
	unreadRequestBody: message(
		'agentConversationPage.unread.requestBody',
		'Under unreadRequest: why it cannot be answered here, and that it passes by itself.',
	),
	unreadShown: message(
		'agentConversationPage.unread.shown',
		'In place of unread.body once closing the screen had no effect, over its rows; unread.stands below says what is left to do.',
	),
	unreadStands: message(
		'agentConversationPage.unread.stands',
		'Under unread, after unread.close was pressed and the screen stayed as it was.',
	),
	unreadStop: message(
		'agentConversationPage.unread.stop',
		'Button under unreadWorking: stops the turn that screen holds up.',
	),
	unreadTerminal: message(
		'agentConversationPage.unread.terminal',
		"Button under unread: shows the Agent's terminal in place of the conversation, where the person can deal with that screen.",
	),
	unreadWorking: message(
		'agentConversationPage.unread.working',
		'As unread.body, while the Agent is at work on a turn that the screen may hold up.',
	),
	unreadWorkingUntold: message(
		'agentConversationPage.unread.workingUntold',
		'As unread.working, where an older Orchbee in the background does not tell what the screen shows.',
	),
	update: message(
		'agentConversationPage.update',
		"Button that updates a plugin on a page of the Agent's.",
	),
	usageAnswers: message(
		'agentConversationPage.usage.answers',
		'Part of what fills the context of a conversation, before how much of it that is.',
	),
	usageCompact: message(
		'agentConversationPage.usage.compact',
		'When the Agent sums up what was said before by itself, to make room; {amount} is a number as 206.5k.',
	),
	usageFiles: message(
		'agentConversationPage.usage.files',
		'Title above the files the Agent wrote for the person, each with how much of the context it fills.',
	),
	usageFree: message(
		'agentConversationPage.usage.free',
		'Part of what fills the context of a conversation, before how much of it that is.',
	),
	usageMcpTools: message(
		'agentConversationPage.usage.mcpTools',
		'Part of what fills the context of a conversation, before how much of it that is.',
	),
	usageMessages: message(
		'agentConversationPage.usage.messages',
		'Part of what fills the context of a conversation, before how much of it that is.',
	),
	usageSkills: message(
		'agentConversationPage.usage.skills',
		'Part of what fills the context of a conversation, before how much of it that is.',
	),
	usageSubagents: message(
		'agentConversationPage.usage.subagents',
		'Part of what fills the context of a conversation, before how much of it that is.',
	),
	usageSystemMessages: message(
		'agentConversationPage.usage.systemMessages',
		'Part of what fills the context of a conversation, before how much of it that is.',
	),
	usageSystemPrompt: message(
		'agentConversationPage.usage.systemPrompt',
		'Part of what fills the context of a conversation, before how much of it that is.',
	),
	usageToolCalls: message(
		'agentConversationPage.usage.toolCalls',
		'Part of what fills the context of a conversation, before how much of it that is.',
	),
	usageTools: message(
		'agentConversationPage.usage.tools',
		'Part of what fills the context of a conversation, before how much of it that is.',
	),
	view: message(
		'agentConversationPage.action.view',
		"Button on a row of a page of the Agent's: shows what the row names.",
	),
	viewDiff: message(
		'agentConversationPage.action.viewDiff',
		"Button on a changed file on a page of the Agent's: shows what changed in it.",
	),
	viewOutput: message(
		'agentConversationPage.action.viewOutput',
		"Button on a background command on the Agent's list of them: shows what it printed.",
	),
	working: message(
		'agentConversationPage.working',
		"Announced to a screen reader while what the person did on a page of the Agent's is carried out.",
	),
});
