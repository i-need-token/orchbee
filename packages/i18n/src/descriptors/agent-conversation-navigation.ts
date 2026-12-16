import { defineMessages } from 'react-intl';

import { enUSAgentConversationNavigationMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSAgentConversationNavigationMessages);

/**
 * Finding one's way in an Agent conversation: its header, finding in it, jumping between the
 * person's messages and back, a file's actions, and what a screen reader is told as it goes on.
 */
export const agentConversationNavigationMessages = defineMessages({
	announceError: message(
		'agentConversationNavigation.announce.error',
		'What a screen reader announces when the Agent reports an error; {text} is the error in its words.',
	),
	announceTurnEnded: message(
		'agentConversationNavigation.announce.turnEnded',
		'What a screen reader announces when the Agent finishes the turn under way.',
	),
	backToPlace: message(
		'agentConversationNavigation.backToPlace',
		'Button beside the one back to the latest, after a jump: scrolls back to what the person was reading before it.',
	),
	empty: message(
		'agentConversationNavigation.empty',
		"Line under the Agent's mark in a conversation with nothing in it yet, which asks the person to send the Agent the first message.",
	),
	fileCopyPath: message(
		'agentConversationNavigation.file.copyPath',
		'Menu item on a file name in the conversation: copies the file’s path.',
	),
	fileOpen: message(
		'agentConversationNavigation.file.open',
		'Menu item on a file name in the conversation: opens the file.',
	),
	fileReveal: message(
		'agentConversationNavigation.file.reveal',
		'Menu item on a file name in the conversation: shows the file in the File Bar.',
	),
	find: message(
		'agentConversationNavigation.find',
		'Header button and shortcut name: opens the bar that finds text in the conversation.',
	),
	findClose: message(
		'agentConversationNavigation.find.close',
		'Button that closes the conversation’s find bar.',
	),
	findLabel: message(
		'agentConversationNavigation.find.label',
		'Accessible name and placeholder of the find bar’s text box.',
	),
	findNext: message(
		'agentConversationNavigation.find.next',
		'Find bar button: goes to the next place the text is found.',
	),
	findNone: message(
		'agentConversationNavigation.find.none',
		'Find bar count when the text is found nowhere in the conversation.',
	),
	findOutputs: message(
		'agentConversationNavigation.find.outputs',
		'Find bar switch: also finds in what commands printed and in the Agent’s thinking, which it skips by default.',
	),
	findPosition: message(
		'agentConversationNavigation.find.position',
		'Find bar count: which of the places found is shown, as "3 of 27".',
	),
	findPrevious: message(
		'agentConversationNavigation.find.previous',
		'Find bar button: goes to the place found before the one shown.',
	),
	findSearching: message(
		'agentConversationNavigation.find.searching',
		'Find bar count while it still reads the conversation; {total} is how many places it found so far.',
	),
	more: message(
		'agentConversationNavigation.more',
		'The menu that holds the actions of a conversation’s header on a touch screen, which names each of them.',
	),
	nextMessage: message(
		'agentConversationNavigation.message.next',
		'Header button and shortcut name: scrolls to the person’s next message in the conversation.',
	),
	previousMessage: message(
		'agentConversationNavigation.message.previous',
		'Header button and shortcut name: scrolls to the person’s message before the one at the top.',
	),
	pullRequest: message(
		'agentConversationNavigation.pullRequest',
		'Header link to the pull request the Agent opened; {number} is its number.',
	),
	pullRequestUnnumbered: message(
		'agentConversationNavigation.pullRequest.unnumbered',
		'Header link to the pull request the Agent opened, where its number is not recorded.',
	),
	statusDisconnected: message(
		'agentConversationNavigation.status.disconnected',
		'Header status: the connection to the Agent is lost.',
	),
	statusEnded: message(
		'agentConversationNavigation.status.ended',
		'Header status: the Agent’s program has ended.',
	),
	stepRunning: message(
		'agentConversationNavigation.step.running',
		'Words a screen reader reads on a step still under way, whose spinner shows it.',
	),
	switchToTerminal: message(
		'agentConversationNavigation.switchToTerminal',
		'Header button: shows the Agent’s terminal in place of the conversation.',
	),
	titleNew: message(
		'agentConversationNavigation.title.new',
		'Header title of a conversation with neither a title nor a message yet.',
	),
});
