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
		'Headline of the home page: the slogan over the demo, two short sentences, each on its own line; <lead> marks the first, in bold, and <rest> the second, in grey.',
	),
	lead: message('website.home.lead', 'Paragraph under the headline.'),
	starOnGitHub: message(
		'website.home.starOnGitHub',
		'Label of the link that invites the visitor to star the Orchbee repository on GitHub: beside the Download button under the headline, and under the demo once its story ends.',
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
	storyLabel: message(
		'website.home.story.label',
		'Accessible name of the home page section where scrolling plays the demo step by step.',
	),
	storySteps: message(
		'website.home.story.steps',
		'Accessible name of the row of dots under the demo, one per step.',
	),
	storyStep: message(
		'website.home.story.step',
		'Accessible name of one dot under the demo, which scrolls to that step; {number} counts from 1.',
	),
	storyDark: message(
		'website.home.story.dark',
		'Toggle button under the demo that shows its window in the dark theme.',
	),
	storyStarLead: message(
		'website.home.story.starLead',
		'Short question before the Star on GitHub link that shows under the demo once its story ends.',
	),
	storyOnePrompt: message(
		'website.home.story.onePrompt',
		'Caption of demo step 1, one line: <b> marks the bold lead, the rest reads in grey; one prompt starts three lead Agents, a Tab each, which start 48 sub-Agents.',
	),
	storyWork: message(
		'website.home.story.work',
		'Caption of demo step 2, one line: <b> marks the bold lead, the rest reads in grey; a sub-Agent at work in its own child terminal.',
	),
	storySidebar: message(
		'website.home.story.sidebar',
		'Caption of demo step 3, one line: <b> marks the bold lead, the rest reads in grey; the Sidebar lists the sub-Agents under their leads.',
	),
	storyBuild: message(
		'website.home.story.build',
		'Caption of demo step 4, one line: <b> marks the bold lead, the rest reads in grey; the Build & test Tab, named as the demo shows it, reruns the build and the whole test suite on every change.',
	),
	storyNeedsYou: message(
		'website.home.story.needsYou',
		'Caption of demo step 5, one line: <b> marks the bold lead, the rest reads in grey; a sub-Agent asks for approval and the person approves it in its Tab.',
	),
	storyVerified: message(
		'website.home.story.verified',
		'Caption of demo step 6, one line: <b> marks the bold lead, the rest reads in grey; hours later the port is done and the whole test suite passes.',
	),
	storyReview: message(
		'website.home.story.review',
		'Caption of demo step 7, one line: <b> marks the bold lead, the rest reads in grey; Source Control lists the ported modules and a diff opens.',
	),
	storyPullRequest: message(
		'website.home.story.pullRequest',
		'Caption of demo step 8, one line: <b> marks the bold lead, the rest reads in grey; the person approves the commit and Claude opens one pull request.',
	),
	storyTerminalInterface: message(
		'website.home.story.terminalInterface',
		'Caption of demo step 9, one line: <b> marks the bold lead, the rest reads in grey; the same Session shown in the terminal interface; orchbee is the command.',
	),
	storyCommandLine: message(
		'website.home.story.commandLine',
		'Caption of demo step 10, one line: <b> marks the bold lead, the rest reads in grey; the orchbee command line reaches every Agent, for scripts and other Agents.',
	),
	featuresLabel: message(
		'website.home.features.label',
		'Accessible name of the section under the demo: five wide rows and three small cells, each about one thing Orchbee does.',
	),
	featuresOrchestration: message(
		'website.home.features.orchestration',
		'First wide row, one bold sentence and one short line: <b> marks the bold sentence, the rest reads in grey; Agents orchestrate each other, as the page lead says: one Agent starts other Agents, gives each a part of the work and waits for them.',
	),
	featuresOrchestrationWindow: message(
		'website.home.features.orchestration.window',
		'Accessible name of the picture of the desktop app in the row about Agents orchestrating each other.',
	),
	featuresSubAgents: message(
		'website.home.features.subAgents',
		'Second wide row, one bold sentence and one short line: <b> marks the bold sentence, the rest reads in grey; an Agent starts each of its sub-Agents in a child terminal of its own Panel, and the Sidebar lists them under it with their states.',
	),
	featuresSubAgentsWindow: message(
		'website.home.features.subAgents.window',
		'Accessible name of the picture of the desktop app in the sub-Agent row: Codex and the sub-Agents it started, in child terminals of its Panel and in the Sidebar.',
	),
	featuresSession: message(
		'website.home.features.session',
		'Third wide row, one bold sentence and one short line: <b> marks the bold sentence, the rest reads in grey; the desktop app, the terminal interface and the command line reach the same Session and its Agents.',
	),
	featuresSessionWindow: message(
		'website.home.features.session.window',
		'Accessible name of the picture in the Session row: the desktop app, the terminal interface and a terminal running the command line, side by side.',
	),
	featuresMachines: message(
		'website.home.features.machines',
		'Fourth wide row, one bold sentence and one short line: <b> marks the bold sentence, the rest reads in grey; computers the person reaches over SSH join the same Session, and a Workspace, a Tab or a single terminal can run on one. Agents cannot start there yet, so it names none.',
	),
	featuresMachinesWindow: message(
		'website.home.features.machines.window',
		'Accessible name of the picture of the desktop app in the machine row: Workspaces and terminals on this computer and two others.',
	),
	featuresReview: message(
		'website.home.features.review',
		'Fifth wide row, one bold sentence and one short line: <b> marks the bold sentence, the rest reads in grey; in the desktop app the File Bar lists the files and Source Control each change with its diff.',
	),
	featuresReviewWindow: message(
		'website.home.features.review.window',
		'Accessible name of the picture in the review row: a diff and Source Control in the File Bar of the desktop app.',
	),
	featuresSearch: message(
		'website.home.features.search',
		'Sixth wide row, one bold sentence and one short line: <b> marks the bold sentence, the rest reads in grey; Search in the desktop app and the terminal interface finds Agents, Workspaces, actions and settings and lists the Agents waiting for the person first, and the desktop app also finds files.',
	),
	featuresSearchWindow: message(
		'website.home.features.search.window',
		'Accessible name of the picture in the Search row: Search open in the desktop app, its top hit an Agent waiting for the person.',
	),
	featuresStates: message(
		'website.home.features.states',
		'Small cell, one sentence beside an icon: each Agent shows its state, so the person sees which one needs them.',
	),
	featuresBackground: message(
		'website.home.features.background',
		'Small cell, one sentence beside an icon: closing the desktop window leaves the Agents working.',
	),
	featuresAgents: message(
		'website.home.features.agents',
		'Small cell, one sentence beside an icon: Orchbee runs more than 30 Agent CLIs unchanged, naming the two best known.',
	),
	installKicker: message(
		'website.home.install.kicker',
		'Lowercase label above the install heading.',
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
