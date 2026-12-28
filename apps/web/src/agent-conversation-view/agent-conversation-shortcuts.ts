import {
	agentConversationComposerMessages,
	agentConversationNavigationMessages,
	type MessageDescriptor,
} from '@orchbee/i18n';
import {
	formatKeyboardShortcutChord,
	matchesKeyboardShortcutChord,
	type KeyboardShortcutChord,
	type KeyboardShortcutEvent,
	type KeyboardShortcutPlatform,
} from '@orchbee/keyboard-shortcuts';

/**
 * What a key does in a conversation view: stop the Agent's turn, interrupt or end the Agent as the
 * same key does in its terminal, send a message to a busy Agent the other common way, go to what it
 * asks of the person, find in the conversation, or go to the person's message before or after the one
 * at the top.
 */
export type ConversationShortcutAction =
	| 'find'
	| 'focus-request'
	| 'interrupt'
	| 'next-message'
	| 'previous-message'
	| 'send-other-way'
	| 'stop';

interface ConversationShortcut {
	readonly action: ConversationShortcutAction;
	/** Unique among Orchbee's shortcuts, which Settings lists once the view takes a place in the product. */
	readonly shortcutId: string;
	readonly name: MessageDescriptor;
	readonly defaults: Readonly<Record<KeyboardShortcutPlatform, KeyboardShortcutChord>>;
	/** Whether it acts while a text box has focus, whose own keys it would otherwise take. */
	readonly inText: boolean;
}

function chord(code: string, modifiers: KeyboardShortcutChord['modifiers']): KeyboardShortcutChord {
	return { code, modifiers };
}

/**
 * The conversation view's shortcuts, which act while focus is anywhere in the view, its input box
 * included unless a key moves the caret there. None takes Escape, which in the view closes a menu or
 * leaves a card, nor Shift+Tab, which moves focus back.
 */
const CONVERSATION_SHORTCUTS: readonly ConversationShortcut[] = [
	// VS Code's Cancel Chat Request is Alt+Backspace on Windows and Control+Escape on macOS and Linux.
	// Escape is admitted only in list scopes, so macOS takes ⌘., its own key for cancelling, and
	// Linux takes Windows' key. Alt+Backspace still undoes typing in a Windows text box while the Agent
	// is idle, since the key acts only while there is a turn to stop.
	{
		action: 'stop',
		defaults: { apple: chord('Period', ['mod']), standard: chord('Backspace', ['alt']) },
		inText: true,
		name: agentConversationComposerMessages.shortcutStop,
		shortcutId: 'agent-conversation.turn.stop',
	},
	// The key of every terminal, which goes to the Agent as it is, for whatever the Agent does with it.
	{
		action: 'interrupt',
		defaults: { apple: chord('KeyC', ['control']), standard: chord('KeyC', ['mod']) },
		inText: true,
		name: agentConversationComposerMessages.shortcutInterrupt,
		shortcutId: 'agent-conversation.agent.interrupt',
	},
	// Enter sends the way the Agent takes a message while it works; the modified Enter of chat inputs,
	// which VS Code's chat takes to send as well, sends the other common way.
	{
		action: 'send-other-way',
		defaults: { apple: chord('Enter', ['mod']), standard: chord('Enter', ['mod']) },
		inText: true,
		name: agentConversationComposerMessages.shortcutSendOtherWay,
		shortcutId: 'agent-conversation.message.sendOtherWay',
	},
	// VS Code's Focus Chat Confirmation.
	{
		action: 'focus-request',
		defaults: { apple: chord('KeyA', ['mod', 'shift']), standard: chord('KeyA', ['mod', 'shift']) },
		inText: true,
		name: agentConversationComposerMessages.shortcutFocusRequest,
		shortcutId: 'agent-conversation.request.focus',
	},
	// The key of find in a page and in VS Code's editor and chat. The conversation sends a program no
	// key but Ctrl+C, so Control+F stays free outside macOS too, unlike a terminal's Control+Shift+F.
	{
		action: 'find',
		defaults: { apple: chord('KeyF', ['mod']), standard: chord('KeyF', ['mod']) },
		inText: true,
		name: agentConversationNavigationMessages.find,
		shortcutId: 'agent-conversation.find.open',
	},
	// A terminal's keys for its previous and next prompt, which the person's messages are here. In a
	// text box they move the caret, so they act only outside one.
	{
		action: 'previous-message',
		defaults: { apple: chord('ArrowUp', ['mod']), standard: chord('ArrowUp', ['mod']) },
		inText: false,
		name: agentConversationNavigationMessages.previousMessage,
		shortcutId: 'agent-conversation.message.previous',
	},
	{
		action: 'next-message',
		defaults: { apple: chord('ArrowDown', ['mod']), standard: chord('ArrowDown', ['mod']) },
		inText: false,
		name: agentConversationNavigationMessages.nextMessage,
		shortcutId: 'agent-conversation.message.next',
	},
];

/** Whether text is selected, in the text field that has the keys or on the page. */
function selectsText(): boolean {
	const { activeElement } = document;
	const field =
		activeElement instanceof HTMLTextAreaElement || activeElement instanceof HTMLInputElement;
	if (field && activeElement.selectionStart !== activeElement.selectionEnd) return true;
	const selection = document.getSelection();
	return selection !== null && !selection.isCollapsed && selection.toString() !== '';
}

/**
 * What a key pressed in a conversation view asks for; null for a key the view leaves alone, as one
 * that moves the caret of the text box `inText` says has focus, or Ctrl+C where it copies text.
 */
export function conversationShortcutAction(
	event: KeyboardShortcutEvent,
	platform: KeyboardShortcutPlatform,
	inText: boolean,
): ConversationShortcutAction | null {
	for (const shortcut of CONVERSATION_SHORTCUTS) {
		if (inText && !shortcut.inText) continue;
		if (matchesKeyboardShortcutChord(event, shortcut.defaults[platform], platform)) {
			// On macOS another key copies.
			const copies = shortcut.action === 'interrupt' && platform === 'standard' && selectsText();
			return copies ? null : shortcut.action;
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
