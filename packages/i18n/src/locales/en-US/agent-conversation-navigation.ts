export const enUSAgentConversationNavigationMessages = {
	'agentConversationNavigation.action.held': '{action} ({reason})',
	'agentConversationNavigation.announce.error': 'Error: {text}',
	'agentConversationNavigation.announce.turnEnded': 'The turn ended',
	'agentConversationNavigation.backToPlace': 'Back to where you were',
	'agentConversationNavigation.conversation.earlier': 'Open an earlier conversation',
	'agentConversationNavigation.conversation.earlierFailed': 'Earlier conversations didn’t open',
	'agentConversationNavigation.conversation.new': 'New conversation',
	'agentConversationNavigation.conversation.newFailed': 'No new conversation started',
	'agentConversationNavigation.conversation.previous': 'Go back to the previous conversation',
	'agentConversationNavigation.conversation.previousFailed':
		'Couldn’t go back to the previous conversation',
	'agentConversationNavigation.empty': 'Send it your first message',
	'agentConversationNavigation.file.copyPath': 'Copy Path',
	'agentConversationNavigation.file.open': 'Open',
	'agentConversationNavigation.file.reveal': 'Reveal in File Bar',
	'agentConversationNavigation.find': 'Find',
	'agentConversationNavigation.find.close': 'Close',
	'agentConversationNavigation.find.label': 'Find in conversation',
	'agentConversationNavigation.find.next': 'Next match',
	'agentConversationNavigation.find.none': 'No results',
	'agentConversationNavigation.find.outputs': 'Also search output and thinking',
	'agentConversationNavigation.find.position': '{index} of {total}',
	'agentConversationNavigation.find.previous': 'Previous match',
	'agentConversationNavigation.find.searching':
		'{total, plural, =0 {Searching…} one {# so far…} other {# so far…}}',
	'agentConversationNavigation.message.next': 'Next message of yours',
	'agentConversationNavigation.message.previous': 'Previous message of yours',
	'agentConversationNavigation.more': 'More',
	'agentConversationNavigation.pullRequest': 'PR #{number}',
	'agentConversationNavigation.pullRequest.unnumbered': 'Pull request',
	'agentConversationNavigation.status.disconnected': 'Disconnected',
	'agentConversationNavigation.status.ended': 'Ended',
	'agentConversationNavigation.step.running': 'Running',
	'agentConversationNavigation.switch.afterQueue':
		'Changing conversation has to wait until the queued messages are sent',
	'agentConversationNavigation.switch.afterSubagents':
		'Changing conversation has to wait until the subagents finish',
	'agentConversationNavigation.switch.afterTurn':
		'Changing conversation has to wait until this turn ends',
	'agentConversationNavigation.switch.alreadyNew': 'This conversation is already new',
	'agentConversationNavigation.switch.underWay': 'Changing conversation…',
	'agentConversationNavigation.switchToTerminal': 'Switch to terminal',
	'agentConversationNavigation.title.new': 'New conversation',
} as const;

export type AgentConversationNavigationMessageId =
	keyof typeof enUSAgentConversationNavigationMessages;
