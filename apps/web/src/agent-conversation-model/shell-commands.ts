import type { ConversationUserMessage } from './agent-conversation';

/** What a text in an input box starts with where it is a command for the person's own shell. */
const SIGN = '!';

/** Whether an input box that holds `text` takes a command for the person's own shell, if any yet. */
export function takesShellCommand(text: string): boolean {
	return text.startsWith(SIGN);
}

/**
 * The command for the person's own shell that `text` is, which its Agent runs there and asks its
 * model nothing for; null for a message. Only its first character makes it one, so a text that starts
 * with a space is a message whatever follows.
 */
export function shellCommandIn(text: string): string | null {
	if (!takesShellCommand(text)) return null;
	const command = text.slice(SIGN.length);
	return command.trim() === '' ? null : command;
}

/** `text` as a message, which a space before it keeps from running where it would as a command. */
export function asMessage(text: string): string {
	return shellCommandIn(text) === null ? text : ` ${text}`;
}

/** What an input box holds for the words of something the person sent, to send it again as it was. */
export function asTyped(text: string, via: ConversationUserMessage['via']): string {
	return via === 'shell' ? `${SIGN}${text}` : asMessage(text);
}

/** The command that `first`, its `!` first, is with `lines` as its next ones. */
export function commandWith(first: string, lines: string): string {
	const command = first.trimEnd();
	return command === SIGN ? `${command}${lines}` : `${command}\n${lines}`;
}

/**
 * `first` and `rest` as one text for an input box, a blank line between, or the one that is not blank.
 * With a message a command goes last, so that no message ever runs with it, and two commands run as
 * the lines of one.
 */
export function joinedTexts(first: string, rest: string): string {
	if (rest.trim() === '') return first;
	if (first.trim() === '') return rest;
	if (!takesShellCommand(first)) return `${first.trimEnd()}\n\n${rest.trimStart()}`;
	if (!takesShellCommand(rest)) return `${rest.trimEnd()}\n\n${first.trimEnd()}`;
	return commandWith(first, rest.slice(SIGN.length).trimStart());
}
