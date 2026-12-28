import { defineMessages } from 'react-intl';

import { enUSWebsiteHomeMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSWebsiteHomeMessages);

export const websiteHomeMessages = defineMessages({
	metaTitle: message(
		'website.home.metaTitle',
		'Document title and search result title of the home page.',
	),
	metaDescription: message(
		'website.home.metaDescription',
		'Search and link-preview description of the home page.',
	),
	title: message(
		'website.home.title',
		'Headline of the home page: the slogan, two short sentences on one line where there is room. <lead> marks the first and <rest> the second, which is quieter.',
	),
	lead: message(
		'website.home.lead',
		'Sentence under the headline. Each agent it names stands in <claude>, <codex> or <agy> and gets its mark before the name; the number of the others stands in <more>, after a mark that changes from one of them to the next.',
	),
	starOnGitHub: message(
		'website.home.starOnGitHub',
		'Label of the link that invites the visitor to star the Orchbee repository on GitHub: beside the Download button under the headline.',
	),
	star: message(
		'website.home.star',
		"Short word beside GitHub's mark on the link in the home page's bar that invites the visitor to star the repository on GitHub; the Star on GitHub label, which must contain it, names the link.",
	),
	facts: message(
		'website.home.facts',
		'Line beside the Download and Star on GitHub buttons while only Windows is published; <repo> marks the words that link to the source repository.',
	),
	factsMacos: message(
		'website.home.factsMacos',
		'Line beside the Download and Star on GitHub buttons once a release offers macOS; <repo> marks the words that link to the source repository.',
	),
	factsLinux: message(
		'website.home.factsLinux',
		'Line beside the Download and Star on GitHub buttons once a release offers Linux but not macOS; <repo> marks the words that link to the source repository.',
	),
	factsAll: message(
		'website.home.factsAll',
		'Line beside the Download and Star on GitHub buttons once a release offers macOS and Linux; <repo> marks the words that link to the source repository.',
	),
	demoLabel: message('website.home.demo.label', 'Accessible name of the demo under the headline.'),
	demoLead: message(
		'website.home.demo.lead',
		'First of three short lines over the demo, each a reason to use Orchbee and a button that plays its demo. Here Claude Code starts Antigravity CLI and Codex and gives each a part of the work. A few words, no full stop.',
	),
	demoNeedsYou: message(
		'website.home.demo.needsYou',
		'Second of the three short lines over the demo: the list of agents shows which one waits for an answer from the person. A few words, no full stop.',
	),
	demoPoint: message(
		'website.home.demo.point',
		'Third of the three short lines over the demo: the person presses a part of their own app, which Orchbee shows beside the agent, and says what to change. A few words, no full stop.',
	),
	demoLeadPicture: message(
		'website.home.demo.leadPicture',
		'Accessible description of the picture of the first demo.',
	),
	demoNeedsYouPicture: message(
		'website.home.demo.needsYouPicture',
		'Accessible description of the picture of the second demo.',
	),
	demoPointPicture: message(
		'website.home.demo.pointPicture',
		'Accessible description of the picture of the third demo.',
	),
	demoPause: message(
		'website.home.demo.pause',
		'Name of the button beside the lines of the demo while one of them plays: it stops the demo.',
	),
	demoPlay: message(
		'website.home.demo.play',
		'Name of the same button while the demo is stopped or has ended: it goes on, or plays again.',
	),
	agentsTitle: message(
		'website.home.agents.title',
		'Heading over a row of marks of the agent command-line programs Orchbee runs. No full stop.',
	),
	agentsLead: message(
		'website.home.agents.lead',
		'Sentence under the heading over the agent marks.',
	),
	agentsMore: message(
		'website.home.agents.more',
		'Word under three dots, the last item of the row of agent marks: a button that shows the marks of all the other agents Orchbee runs.',
	),
	agentsFewer: message(
		'website.home.agents.fewer',
		'Words under the same button while the marks of all agents are shown: it takes the others away again.',
	),
	compareLabel: message(
		'website.home.compare.label',
		'Accessible name of the two pictures side by side that compare many terminal windows with Orchbee.',
	),
	compareTerminals: message(
		'website.home.compare.terminals',
		'Sentence over a pile of terminal windows, one of which waits for the person: finding it takes a search. The next sentence answers it, over the same agents in Orchbee.',
	),
	compareTerminalsLead: message(
		'website.home.compare.terminals.lead',
		'Under the sentence about ten terminals: one of the agents in the pile asks the person something, and its window is mostly covered.',
	),
	compareTerminalsPicture: message(
		'website.home.compare.terminals.picture',
		'Accessible description of the pile of terminal windows.',
	),
	compareOrchbee: message(
		'website.home.compare.orchbee',
		'Answers the sentence about ten terminals, over a picture of the same ten agents in one list.',
	),
	compareOrchbeeLead: message(
		'website.home.compare.orchbee.lead',
		'Under the answer: in the list, the agent that waits for the person has a yellow hexagon.',
	),
	compareOrchbeePicture: message(
		'website.home.compare.orchbee.picture',
		'Accessible description of the picture of ten agents in the list of the Orchbee app.',
	),
	conversationTitle: message(
		'website.home.conversation.title',
		'Heading over a picture of an agent shown as a conversation, with messages and buttons, in place of its terminal. A switch in the app changes between the two. No full stop.',
	),
	conversationLead: message(
		'website.home.conversation.lead',
		'Sentences under the heading about the conversation: what it shows, and that the terminal is still there.',
	),
	conversationAgents: message(
		'website.home.conversation.agents',
		'Small note under those sentences: of the agents Orchbee runs, only Antigravity CLI can be shown as a conversation so far. <issue> marks the words that link to a GitHub issue, where people leave a comment with the agent they want it for next.',
	),
	conversationPicture: message(
		'website.home.conversation.picture',
		'Accessible description of the picture of an agent shown as a conversation.',
	),
	planTitle: message(
		'website.home.plan.title',
		'Title of a card under the picture of a conversation, about 20 letters: the agent writes a plan and waits until the person approves it.',
	),
	planLead: message(
		'website.home.plan.lead',
		'One or two short sentences under that title. “It” is the agent.',
	),
	planPicture: message(
		'website.home.plan.picture',
		'Accessible description of the picture of the card about plans.',
	),
	questionTitle: message(
		'website.home.question.title',
		'Title of a card under the picture of a conversation, about 20 letters: the agent asks something and the person clicks one of its answers.',
	),
	questionLead: message(
		'website.home.question.lead',
		'One short sentence under that title. “It” is the agent.',
	),
	questionPicture: message(
		'website.home.question.picture',
		'Accessible description of the picture of the card about questions.',
	),
	modelTitle: message(
		'website.home.model.title',
		'Title of a card under the picture of a conversation, about 20 letters: the person changes the model the agent runs on.',
	),
	modelLead: message(
		'website.home.model.lead',
		'Two short sentences under that title: how long the model thinks before it answers can be set, and a small ring beside the model shows how much of the context is used.',
	),
	modelPicture: message(
		'website.home.model.picture',
		'Accessible description of the picture of the card about models.',
	),
	crewTitle: message(
		'website.home.crew.title',
		'Heading over a picture of 48 sub-agents started by three agents after one request from the person. No full stop.',
	),
	crewLead: message('website.home.crew.lead', 'Sentences under the heading about 48 sub-agents.'),
	crewPicture: message(
		'website.home.crew.picture',
		'Accessible description of the picture of the 48 sub-agents.',
	),
	backTitle: message(
		'website.home.back.title',
		'Heading: agents go on without the window, and the person returns to them from the app or a terminal.',
	),
	backLead: message(
		'website.home.back.lead',
		'Sentences under the heading about closing the window.',
	),
	backApp: message(
		'website.home.back.app',
		'Name over the first of two pictures of the same agents: the desktop app.',
	),
	backTerminal: message(
		'website.home.back.terminal',
		'Name over the second of two pictures of the same agents: Orchbee in a terminal, which also works from another computer over SSH.',
	),
	backPicture: message(
		'website.home.back.picture',
		'Accessible description of the two pictures of the same agents.',
	),
	moreTitle: message(
		'website.home.more.title',
		'Heading over eight cards, each about one more thing the app does. No full stop.',
	),
	moreLead: message(
		'website.home.more.lead',
		'Sentence under the heading over the eight cards: a few of the things they are about, all in one window.',
	),
	worktreesTitle: message(
		'website.home.worktrees.title',
		'Title of the card about Git worktrees: each job gets a checkout and a branch of its own. No full stop.',
	),
	worktreesLead: message(
		'website.home.worktrees.lead',
		'Sentences of the card about Git worktrees: how one is opened, what it is good for, and that it goes together with its merged branch.',
	),
	worktreesPicture: message(
		'website.home.worktrees.picture',
		'Accessible description of the picture of the card about Git worktrees.',
	),
	commandsTitle: message(
		'website.home.commands.title',
		'Title of the card about an agent that starts and directs another one. No full stop.',
	),
	commandsLead: message(
		'website.home.commands.lead',
		'Sentence of the card about an agent that starts and directs another one with Orchbee’s command.',
	),
	commandsPicture: message(
		'website.home.commands.picture',
		'Accessible description of the picture of an agent that starts another one with a command.',
	),
	searchTitle: message(
		'website.home.search.title',
		'Title of the card about the search over everything in the app. No full stop.',
	),
	searchLead: message(
		'website.home.search.lead',
		'Sentences of the card about search: what it finds, and that agents waiting for the person lead the list.',
	),
	searchPicture: message(
		'website.home.search.picture',
		'Accessible description of the picture of the search.',
	),
	tabsTitle: message(
		'website.home.tabs.title',
		'Title of the card about tabs that split the window. No full stop.',
	),
	tabsLead: message(
		'website.home.tabs.lead',
		'Sentences of the card about tabs: everything is one, and one can be dragged to an edge or float.',
	),
	tabsPicture: message(
		'website.home.tabs.picture',
		'Accessible description of the picture of tabs dragged side by side.',
	),
	reviewTitle: message(
		'website.home.review.title',
		'Heading of the picture of a changed file. No full stop.',
	),
	reviewLead: message(
		'website.home.review.lead',
		'Sentence under the heading about reading changes.',
	),
	reviewPicture: message(
		'website.home.review.picture',
		'Accessible description of the picture of a changed file.',
	),
	portsTitle: message('website.home.ports.title', 'Title of the card about ports and servers.'),
	portsLead: message(
		'website.home.ports.lead',
		'Under the title of the card about ports: each agent starts servers of its own, on one port after another. The page lists them all, and opens, finds or stops each.',
	),
	portsPicture: message(
		'website.home.ports.picture',
		'Text alternative of the picture of the servers that run in each workspace.',
	),
	graphTitle: message('website.home.graph.title', 'Title of the card about the Git graph.'),
	graphLead: message(
		'website.home.graph.lead',
		'Under the title of the card about the Git graph, which also merges, rebases and undoes.',
	),
	graphPicture: message(
		'website.home.graph.picture',
		'Text alternative of the picture of all branches in one graph.',
	),
	machinesTitle: message(
		'website.home.machines.title',
		'Heading of the picture of agents and terminals on several computers. No full stop.',
	),
	machinesLead: message(
		'website.home.machines.lead',
		'Sentence under the heading about other computers.',
	),
	machinesPicture: message(
		'website.home.machines.picture',
		'Accessible description of the picture of several computers in one list.',
	),
	themesTitle: message(
		'website.home.themes.title',
		'Heading over a picture of the app in several color themes. No full stop.',
	),
	themesLead: message(
		'website.home.themes.lead',
		'Sentences under the heading about color themes: how many there are, that the theme color, the one of buttons and links, is free to choose, and that the app can use one theme by day and another by night.',
	),
	themesPicture: message(
		'website.home.themes.picture',
		'Accessible description of the picture of the app in several color themes.',
	),
	installTitle: message('website.home.install.title', 'Heading of the install section.'),
	installLead: message('website.home.install.lead', 'Paragraph under the install heading.'),
	installReleaseNotes: message(
		'website.home.install.releaseNotes',
		'Link to the notes of the published release.',
	),
	installLeadMacos: message(
		'website.home.install.leadMacos',
		'Paragraph under the install heading once a release offers macOS downloads.',
	),
	installLeadLinux: message(
		'website.home.install.leadLinux',
		'Paragraph under the install heading once a release offers Linux downloads but no macOS ones.',
	),
	installLeadAll: message(
		'website.home.install.leadAll',
		'Paragraph under the install heading once a release offers macOS and Linux downloads.',
	),
	installSource: message(
		'website.home.install.source',
		'Row of the source build shown while no release is published.',
	),
	installSourceRequirements: message(
		'website.home.install.sourceRequirements',
		'What the source build needs.',
	),
	installSourceStart: message(
		'website.home.install.sourceStart',
		'Row that shows how to start the desktop app from the source build.',
	),
	installSourceNote: message(
		'website.home.install.sourceNote',
		'Note under the source build rows.',
	),
});
