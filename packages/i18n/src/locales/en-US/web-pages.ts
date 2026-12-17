export const enUSWebPagesMessages = {
	'webPages.category': 'Web Page',
	'webPages.copyUrl': 'Copy URL',
	'webPages.openInSystemBrowser': 'Open in System Browser',
	'webPages.openInSystemBrowser.onlyOn': 'Only reachable on {machine}',
	'webPages.profile': 'Profile: {name}',
	'webPages.profile.temporary': 'Temporary',
} as const;

export type WebPagesMessageId = keyof typeof enUSWebPagesMessages;
