import type { DesktopSecureKeyboardEntryMessageId } from '../en-US';

export const jaJPDesktopSecureKeyboardEntryMessages = {
	'desktop.secureKeyboardEntry.action.toggle': 'セキュアなキーボード入力',
	'desktop.secureKeyboardEntry.category': '入力のセキュリティ',
} as const satisfies Readonly<Partial<Record<DesktopSecureKeyboardEntryMessageId, string>>>;
