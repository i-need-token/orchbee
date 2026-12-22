import type { DesktopSecureKeyboardEntryMessageId } from '../en-US';

export const koKRDesktopSecureKeyboardEntryMessages = {
	'desktop.secureKeyboardEntry.action.toggle': '보안 키보드 입력',
	'desktop.secureKeyboardEntry.category': '입력 보안',
} as const satisfies Readonly<Partial<Record<DesktopSecureKeyboardEntryMessageId, string>>>;
