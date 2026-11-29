/**
 * A new file operation's ID, 128 random bits as 32 lowercase hex digits and never all zero, so the
 * backend runs it once however often it hears it.
 */
export function mutationRequestId(): string {
	const bytes = crypto.getRandomValues(new Uint8Array(16));
	bytes[0] = (bytes[0] ?? 0) | 1;
	return Array.from(bytes, (byte) => byte.toString(16).padStart(2, '0')).join('');
}
