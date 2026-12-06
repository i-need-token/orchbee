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
	facts: message(
		'website.home.facts',
		'Line beside the Download and GitHub buttons while only Windows is published; <repo> marks the words that link to the source repository.',
	),
	factsMacos: message(
		'website.home.factsMacos',
		'Line beside the Download and GitHub buttons once a release offers macOS; <repo> marks the words that link to the source repository.',
	),
	factsLinux: message(
		'website.home.factsLinux',
		'Line beside the Download and GitHub buttons once a release offers Linux but not macOS; <repo> marks the words that link to the source repository.',
	),
	factsAll: message(
		'website.home.factsAll',
		'Line beside the Download and GitHub buttons once a release offers macOS and Linux; <repo> marks the words that link to the source repository.',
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
	storyOnePrompt: message(
		'website.home.story.onePrompt',
		'Caption of demo step 1, one line: <b> marks the bold lead, the rest reads in grey; one prompt starts three lead Agents, which start 48 sub-Agents.',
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
		'Caption of demo step 4, one line: <b> marks the bold lead, the rest reads in grey; the Build & test Tab, named as the demo shows it, reruns its checks on every change.',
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
	paletteLabel: message(
		'website.home.palette.label',
		'Accessible name of the preview-only row of swatches that picks the color behind the demo; it goes once a color is chosen.',
	),
	paletteCobalt: message('website.home.palette.cobalt', 'Swatch name: a soft cobalt blue.'),
	paletteSky: message('website.home.palette.sky', 'Swatch name: a soft sky blue.'),
	paletteViolet: message('website.home.palette.violet', 'Swatch name: a soft violet.'),
	paletteSand: message('website.home.palette.sand', 'Swatch name: a warm sand.'),
	paletteNeutral: message('website.home.palette.neutral', 'Swatch name: a neutral gray.'),
	featuresLabel: message(
		'website.home.features.label',
		'Accessible name of the row of cards under the demo, each about one thing Orchbee does.',
	),
	featuresStates: message(
		'website.home.features.states',
		'Card text: <b> marks the bold lead, the rest reads in grey; the Sidebar shows each Agent state as it changes.',
	),
	featuresStatesWindow: message(
		'website.home.features.states.window',
		'Accessible name of the cropped picture of the desktop app on the Agent states card.',
	),
	featuresCommandLine: message(
		'website.home.features.commandLine',
		'Card text: <b> marks the bold lead, the rest reads in grey; the orchbee command line reaches every Agent.',
	),
	featuresCommandLineWindow: message(
		'website.home.features.commandLine.window',
		'Accessible name of the cropped picture of a terminal on the command line card; the command stays in English.',
	),
	featuresAgents: message(
		'website.home.features.agents',
		'Card text: <b> marks the bold lead, the rest reads in grey; Orchbee runs the Agent CLIs people already use, unchanged.',
	),
	featuresAgentsList: message(
		'website.home.features.agents.list',
		'Accessible name of the list of recognized Agent CLI names on the Agents card.',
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
	installApp: message(
		'website.home.install.app',
		'Install section title when one platform is published; it names no platform.',
	),
	installNpm: message('website.home.install.npm', 'What the npm package contains.'),
	installNpmNote: message(
		'website.home.install.npmNote',
		'Requirement and contents of the npm package.',
	),
	installStart: message(
		'website.home.install.start',
		'Row that shows how to start Orchbee after installing.',
	),
	installStartNote: message('website.home.install.startNote', 'What the start command opens.'),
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
	installPlatform: message(
		'website.home.install.platform',
		'Accessible label for the platform switcher in the install section.',
	),
	installTabNpm: message(
		'website.home.install.tabNpm',
		'Tab label for npm CLI-only installation instructions.',
	),
	installStartNoteMacos: message(
		'website.home.install.startNoteMacos',
		'What the start command opens, once a release offers macOS downloads.',
	),
	installStartNoteLinux: message(
		'website.home.install.startNoteLinux',
		'What the start command opens, once a release offers Linux downloads but no macOS ones.',
	),
	installStartNoteAll: message(
		'website.home.install.startNoteAll',
		'What the start command opens, once a release offers macOS and Linux downloads.',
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
