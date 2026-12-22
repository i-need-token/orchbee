/** `text` without its white space, by which a text the Agent drew anew is told for the same one. */
export function withoutSpace(text: string): string {
	return text.replace(/\s+/gu, '');
}
