import { projectedTerminalMessages as messages } from '@orchbee/i18n';

/** What opening and copying a link is called, by what it names, in its bar and in a menu on it. */
export const LINK_WORDS = {
	email: { copy: messages.linkCopyEmail, open: messages.linkOpenEmail },
	file: { copy: messages.linkCopyPath, open: messages.linkOpenFile },
	web: { copy: messages.linkCopy, open: messages.linkOpenUrl },
} as const;
