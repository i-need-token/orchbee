import { defineMessages } from 'react-intl';

import { enUSAgentConversationNavigationMessages } from '../locales';
import { createMessageDescriptorFactory } from './createMessageDescriptorFactory';

const message = createMessageDescriptorFactory(enUSAgentConversationNavigationMessages);

/**
 * Finding one's way in an Agent conversation: the ways from the header and menu of the Panel it shows
 * in, finding in it, jumping between the person's messages and back, a file's actions, and what a
 * screen reader is told as it goes on.
 */
export const agentConversationNavigationMessages = defineMessages({
	actionHeld: message(
		'agentConversationNavigation.action.held',
		'Tooltip and accessible name of a greyed button in a Panel’s header that goes to another conversation: {action} is what it does, {reason} why it cannot be used now.',
	),
	announceError: message(
		'agentConversationNavigation.announce.error',
		'What a screen reader announces when the Agent reports an error that only its own words tell of; {text} is those.',
	),
	announceTurnEnded: message(
		'agentConversationNavigation.announce.turnEnded',
		'What a screen reader announces when the Agent finishes the turn under way.',
	),
	backToPlace: message(
		'agentConversationNavigation.backToPlace',
		'Button beside the one back to the latest, after a jump: scrolls back to what the person was reading before it.',
	),
	continueConversation: message(
		'agentConversationNavigation.conversation.continue',
		'Button beside the words that the Agent has exited, in the input box and in a Panel that shows only those words: opens the Agent again in this conversation.',
	),
	continueConversationFailed: message(
		'agentConversationNavigation.conversation.continueFailed',
		'Note above the input box, and in a Panel that shows only that the Agent has exited, when the Agent did not open again in the conversation; the reason follows it.',
	),
	copyConversationFailed: message(
		'agentConversationNavigation.conversation.copyFailed',
		'Said by the input box where the Agent did not go on in a copy of the conversation; a reason may follow.',
	),
	conversationGone: message(
		'agentConversationNavigation.conversation.gone',
		'Why the Agent did not go to an earlier conversation, behind previousConversationFailed or resumeConversationFailed and a colon.',
	),
	earlierAll: message(
		'agentConversationNavigation.earlier.all',
		'Button beside the last few earlier conversations under the input box of a new one, which lists all of them.',
	),
	earlierClose: message(
		'agentConversationNavigation.earlier.close',
		"Accessible name and tooltip of the button that closes the list of the Agent's earlier conversations above the input box.",
	),
	earlierConversation: message(
		'agentConversationNavigation.conversation.earlier',
		'Button in a Panel’s header, and its menu item where the header is narrow: opens the list of the Agent’s earlier conversations in this folder above the input box, where the person picks one.',
	),
	earlierFailed: message(
		'agentConversationNavigation.earlier.failed',
		"In the list of the Agent's earlier conversations, when they could not be listed; a button to try again follows.",
	),
	earlierLabel: message(
		'agentConversationNavigation.earlier.label',
		"Accessible name of the list of the Agent's earlier conversations in this folder, which opens above the input box.",
	),
	earlierLoading: message(
		'agentConversationNavigation.earlier.loading',
		"In the list of the Agent's earlier conversations while they are being listed.",
	),
	earlierManage: message(
		'agentConversationNavigation.earlier.manage',
		"Last row of the list of the Agent's earlier conversations: opens the Agent's list of all its conversations, where the person deletes them.",
	),
	earlierManageFailed: message(
		'agentConversationNavigation.earlier.manageFailed',
		"Note above the input box when the Agent's list of all its conversations did not open; the reason follows it.",
	),
	earlierNoMatch: message(
		'agentConversationNavigation.earlier.noMatch',
		"In the list of the Agent's earlier conversations when no title holds what the person searched for.",
	),
	earlierNone: message(
		'agentConversationNavigation.earlier.none',
		"In the list of the Agent's earlier conversations when the Agent has none in this folder.",
	),
	earlierOlder: message(
		'agentConversationNavigation.earlier.older',
		"Last line of the list of the Agent's earlier conversations when older ones were left out.",
	),
	earlierOpen: message(
		'agentConversationNavigation.earlier.open',
		'In the list of earlier conversations, beside how long ago one was active: it is open in another tab, and choosing it goes there.',
	),
	earlierOpenOutside: message(
		'agentConversationNavigation.earlier.openOutside',
		'In the list of earlier conversations, beside how long ago one was active: the Agent has it open in a terminal that is not Orchbee’s. Choosing it opens it here all the same.',
	),
	earlierSearch: message(
		'agentConversationNavigation.earlier.search',
		"Placeholder and accessible name of the field that searches the Agent's earlier conversations by their titles.",
	),
	earlierUntitled: message(
		'agentConversationNavigation.earlier.untitled',
		"Row of an earlier conversation that has no title, in the list of the Agent's earlier conversations.",
	),
	elsewhereCopy: message(
		'agentConversationNavigation.elsewhere.copy',
		'A button beside the line that the conversation is open in another place too: the Agent copies the conversation and goes on in the copy, which only this tab has.',
	),
	elsewhereOutside: message(
		'agentConversationNavigation.elsewhere.outside',
		"Above the input box, where the Agent has the conversation open in a terminal that is not Orchbee's too: two runs of the Agent, neither of which learns what the other is sent; agent is the Agent's name.",
	),
	elsewhereShow: message(
		'agentConversationNavigation.elsewhere.show',
		'A button beside the line that the conversation is open in another tab too, which goes to that tab.',
	),
	elsewhereTab: message(
		'agentConversationNavigation.elsewhere.tab',
		"Above the input box, where the Agent has the conversation open in another tab too: two runs of the Agent, neither of which learns what the other is sent; agent is the Agent's name.",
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
		'Item in a Panel’s menu and shortcut name: opens the bar that finds text in the conversation.',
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
	nextMessage: message(
		'agentConversationNavigation.message.next',
		'Item in a Panel’s menu and shortcut name: scrolls to the person’s next message in the conversation.',
	),
	openAgentAgain: message(
		'agentConversationNavigation.conversation.openAgain',
		"The button of conversation.continue where nothing was said in the conversation yet: opens the Agent again with a new one; agent is the Agent's name.",
	),
	openAgentAgainFailed: message(
		'agentConversationNavigation.conversation.openAgainFailed',
		"The note of conversation.continueFailed where nothing was said in the conversation yet; agent is the Agent's name.",
	),
	previousMessage: message(
		'agentConversationNavigation.message.previous',
		'Item in a Panel’s menu and shortcut name: scrolls to the person’s message before the one at the top.',
	),
	newConversation: message(
		'agentConversationNavigation.conversation.new',
		'Button in a Panel’s header, and its menu item where the header is narrow: has the Agent start another conversation; the one that shows stays among its earlier ones.',
	),
	newConversationFailed: message(
		'agentConversationNavigation.conversation.newFailed',
		'Note above the input box when the Agent did not start another conversation; the reason follows it.',
	),
	previousConversation: message(
		'agentConversationNavigation.conversation.previous',
		'Button under the Agent’s mark in a conversation with nothing in it yet: goes back to the conversation the Agent was in before it.',
	),
	previousConversationFailed: message(
		'agentConversationNavigation.conversation.previousFailed',
		'Note above the input box when the Agent did not go back to the conversation before this one; the reason follows it.',
	),
	pullRequest: message(
		'agentConversationNavigation.pullRequest',
		'Item in a Panel’s menu that opens the pull request the Agent opened; {number} is its number.',
	),
	pullRequestUnnumbered: message(
		'agentConversationNavigation.pullRequest.unnumbered',
		'Item in a Panel’s menu that opens the pull request the Agent opened, where its number is not recorded.',
	),
	resumeConversationFailed: message(
		'agentConversationNavigation.conversation.resumeFailed',
		'Note above the input box when the earlier conversation the person picked did not open; the reason follows it.',
	),
	startTitle: message(
		'agentConversationNavigation.start.title',
		"What a new conversation asks over its input box. agent is the Agent's name, a product name, and folder the name of the folder it works in; both may be menu buttons in the sentence.",
	),
	startTitleNoFolder: message(
		'agentConversationNavigation.start.titleNoFolder',
		"What a new conversation asks over its input box where nothing tells the Agent's folder. agent is the Agent's name, a product name.",
	),
	startWorktreeOf: message(
		'agentConversationNavigation.start.worktreeOf',
		'In the question of a new conversation, in place of the folder it works in, where the Agent is to work in a new Git worktree of it.',
	),
	stepRunning: message(
		'agentConversationNavigation.step.running',
		'Words a screen reader reads on a step still under way, whose spinner shows it.',
	),
	switchAfterCommand: message(
		'agentConversationNavigation.switch.afterCommand',
		'Why the person cannot go to another conversation yet: the Agent waits for a command they ran in their own shell.',
	),
	switchAfterQueue: message(
		'agentConversationNavigation.switch.afterQueue',
		'Why the person cannot go to another conversation now, on the greyed actions that do and above the input box: messages they sent still wait for the Agent to take them.',
	),
	switchAfterSubagents: message(
		'agentConversationNavigation.switch.afterSubagents',
		'Why the person cannot go to another conversation now, on the greyed actions that do and above the input box: subagents still work for this one.',
	),
	switchAfterTurn: message(
		'agentConversationNavigation.switch.afterTurn',
		'Why the person cannot go to another conversation now, on the greyed actions that do and above the input box: the Agent is at work on a turn.',
	),
	switchAlreadyNew: message(
		'agentConversationNavigation.switch.alreadyNew',
		'Why New conversation is greyed in a conversation with nothing in it yet.',
	),
	switching: message(
		'agentConversationNavigation.switch.underWay',
		'On the greyed actions that go to another conversation and above the input box, while the Agent goes to one.',
	),
});
