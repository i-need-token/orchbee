const HEX = /^#?(?:([\da-f]{3})|([\da-f]{6}))$/iu;

/**
 * The color a person typed, as `#rrggbb`: three or six hexadecimal digits, with or without the `#`.
 * Null where the text is no such color.
 */
export function parseColor(typed: string): string | null {
	const match = HEX.exec(typed.trim());
	if (match === null) return null;
	const [, short, long] = match;
	const digits = long ?? [...(short ?? '')].map((digit) => digit + digit).join('');
	return `#${digits.toLowerCase()}`;
}
