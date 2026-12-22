import type { DesktopSecureKeyboardEntryMessageId } from '../en-US';

export const zhTWDesktopSecureKeyboardEntryMessages = {
	'desktop.secureKeyboardEntry.action.toggle': '安全鍵盤輸入',
	'desktop.secureKeyboardEntry.category': '輸入安全性',
} as const satisfies Readonly<Partial<Record<DesktopSecureKeyboardEntryMessageId, string>>>;
