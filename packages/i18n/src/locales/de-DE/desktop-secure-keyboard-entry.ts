import type { DesktopSecureKeyboardEntryMessageId } from '../en-US';

export const deDEDesktopSecureKeyboardEntryMessages = {
	'desktop.secureKeyboardEntry.action.toggle': 'Sichere Tastatureingabe',
	'desktop.secureKeyboardEntry.category': 'Eingabesicherheit',
} as const satisfies Readonly<Partial<Record<DesktopSecureKeyboardEntryMessageId, string>>>;
