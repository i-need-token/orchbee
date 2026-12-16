export const enUSAgentConversationNavigationMessages = {
	'agentConversationNavigation.announce.error': 'Error: {text}',
	'agentConversationNavigation.announce.turnEnded': 'The turn ended',
	'agentConversationNavigation.backToPlace': 'Back to where you were',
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
	'agentConversationNavigation.switchToTerminal': 'Switch to terminal',
	'agentConversationNavigation.title.new': 'New conversation',
} as const;

export type AgentConversationNavigationMessageId =
	keyof typeof enUSAgentConversationNavigationMessages;
