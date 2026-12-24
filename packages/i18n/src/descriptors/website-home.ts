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
		'Headline of the home page: the slogan over the demo, one short sentence.',
	),
	lead: message(
		'website.home.lead',
		'Sentence under the headline that says in plain words what Orchbee is.',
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
	demoStart: message(
		'website.home.demo.start',
		'First of three short lines over the demo, each a reason to use Orchbee and a button that plays its scene. Here Claude Code starts Codex and OpenCode and gives each a part of the work. A few words, no full stop.',
	),
	demoNeedsYou: message(
		'website.home.demo.needsYou',
		'Second of the three short lines over the demo: the list of agents shows which one waits for an answer from the person. A few words, no full stop.',
	),
	demoAway: message(
		'website.home.demo.away',
		'Third of the three short lines over the demo: the window closes and the agents go on working. A few words, no full stop.',
	),
	demoAwayWorking: message(
		'website.home.demo.awayWorking',
		'Words under the marks of four agents while the demo shows Orchbee with its window closed.',
	),
	demoAwayDone: message(
		'website.home.demo.awayDone',
		'Replaces the words under the marks of the four agents once all of them have finished, just before the window opens again.',
	),
	demoPause: message('website.home.demo.pause', 'Name of the button that pauses the demo.'),
	demoPlay: message('website.home.demo.play', 'Name of the button that plays the paused demo.'),
	demoWindow: message(
		'website.home.demo.window',
		'Accessible description of the picture of the Orchbee application in the demo.',
	),
	agentsTitle: message(
		'website.home.agents.title',
		'Heading over a row of marks of the agent command-line programs Orchbee runs. No full stop.',
	),
	agentsLead: message(
		'website.home.agents.lead',
		'Sentence under the heading over the agent marks.',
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
	crewTitle: message(
		'website.home.crew.title',
		'Heading over a picture of 48 agents started by three others after one request from the person. No full stop.',
	),
	crewLead: message('website.home.crew.lead', 'Sentences under the heading about 48 agents.'),
	crewPicture: message(
		'website.home.crew.picture',
		'Accessible description of the picture of the 48 agents.',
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
	moreLabel: message(
		'website.home.more.label',
		'Accessible name of the last two pictures side by side: reviewing changes, and other computers.',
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
