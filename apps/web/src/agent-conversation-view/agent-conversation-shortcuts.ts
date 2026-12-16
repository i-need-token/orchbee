import { agentConversationComposerMessages, type MessageDescriptor } from '@orchbee/i18n';
import {
	formatKeyboardShortcutChord,
	matchesKeyboardShortcutChord,
	type KeyboardShortcutChord,
	type KeyboardShortcutEvent,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';

/** What a key does in a conversation view: stop the Agent's turn, or go to what it asks of the person. */
export type ConversationShortcutAction = 'focus-request' | 'stop';

interface ConversationShortcut {
	readonly action: ConversationShortcutAction;
	/** Unique among Orchbee's shortcuts, which Settings lists once the view takes a place in the product. */
	readonly shortcutId: string;
	readonly name: MessageDescriptor;
	readonly defaults: Readonly<Record<KeyboardShortcutPlatform, KeyboardShortcutChord>>;
}

function chord(code: string, modifiers: KeyboardShortcutChord['modifiers']): KeyboardShortcutChord {
	return { code, modifiers };
}

/**
 * The conversation view's shortcuts, which act while focus is anywhere in the view, its input box
 * included. Neither takes Escape, which in the view closes a menu or leaves a card, nor Shift+Tab,
 * which moves focus back.
 */
const CONVERSATION_SHORTCUTS: readonly ConversationShortcut[] = [
	// VS Code's Cancel Chat Request is Alt+Backspace on Windows and Control+Escape on macOS and Linux.
	// Escape is admitted only in list scopes, so macOS takes ⌘., its own key for cancelling, and
	// Linux takes Windows' key. Alt+Backspace still undoes typing in a Windows text box while the Agent
	// is idle, since the key acts only while there is a turn to stop.
	{
		action: 'stop',
		defaults: { apple: chord('Period', ['mod']), standard: chord('Backspace', ['alt']) },
		name: agentConversationComposerMessages.shortcutStop,
		shortcutId: 'agent-conversation.turn.stop',
	},
	// VS Code's Focus Chat Confirmation.
	{
		action: 'focus-request',
		defaults: { apple: chord('KeyA', ['mod', 'shift']), standard: chord('KeyA', ['mod', 'shift']) },
		name: agentConversationComposerMessages.shortcutFocusRequest,
		shortcutId: 'agent-conversation.request.focus',
	},
];

/** What a key pressed in a conversation view asks for; null for a key the view leaves alone. */
export function conversationShortcutAction(
	event: KeyboardShortcutEvent,
	platform: KeyboardShortcutPlatform,
): ConversationShortcutAction | null {
	for (const shortcut of CONVERSATION_SHORTCUTS) {
		if (matchesKeyboardShortcutChord(event, shortcut.defaults[platform], platform)) {
			return shortcut.action;
		}
	}
	return null;
}

/** The keys that do `action`, as the platform writes them. */
export function conversationShortcutKeys(
	action: ConversationShortcutAction,
	platform: KeyboardShortcutPlatform,
): string | null {
	const shortcut = CONVERSATION_SHORTCUTS.find((entry) => entry.action === action);
	return shortcut === undefined
		? null
		: formatKeyboardShortcutChord(shortcut.defaults[platform], platform);
}
