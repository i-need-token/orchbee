/** A part of a commit's message: text, or something in it that leads somewhere. */
export interface MessagePart {
	readonly kind: 'commit' | 'text' | 'url';
	readonly text: string;
}

/** An address without the punctuation that ends its sentence, or the name of a commit. */
const LINK = /https?:\/\/[^\s<>"'`]*[^\s<>"'`.,;:!?)\]}]|\b[0-9a-f]{7,64}\b/gu;

/** What a commit's message says after its subject; empty for nothing more. */
export function messageBody(message: string): string {
	const end = message.search(/\n[^\S\n]*\n/u);
	return end === -1 ? '' : message.slice(end).trim();
}

/** Takes a message apart where it names an address, or a commit the history has. */
export function messageParts(
	message: string,
	isCommit: (digits: string) => boolean,
): readonly MessagePart[] {
	const parts: MessagePart[] = [];
	let done = 0;
	for (const { 0: found, index } of message.matchAll(LINK)) {
		const kind = found.startsWith('http') ? 'url' : 'commit';
		if (kind === 'commit' && !isCommit(found)) continue;
		if (index > done) parts.push({ kind: 'text', text: message.slice(done, index) });
		parts.push({ kind, text: found });
		done = index + found.length;
	}
	if (done < message.length) parts.push({ kind: 'text', text: message.slice(done) });
	return parts;
}
