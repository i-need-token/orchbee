/**
 * What VS Code's Explorer says of a name typed for a new or renamed item: why it cannot be used,
 * or, for `whitespace`, a warning that lets it through. `name` is the typed name as checked.
 */
export type ExplorerNameMessage =
	| { readonly kind: 'empty' | 'slash' | 'whitespace' }
	| { readonly kind: 'exists' | 'invalid'; readonly name: string };

interface ExplorerNameContext {
	/** The item's name now; empty for one being created. */
	readonly current: string;
	/**
	 * Whether another item of the folder already bears the name, compared as the folder's machine
	 * compares names, so a rename that changes only case passes where case is ignored.
	 */
	readonly taken: (name: string) => boolean;
	/** Whether the folder's machine runs Windows, whose names VS Code checks more strictly. */
	readonly windows: boolean;
}

/** The characters Windows refuses in a name, and the only one other systems refuse. */
const WINDOWS_INVALID_CHARACTERS = /[\\/:*?"<>|]/u;
const OTHER_INVALID_CHARACTERS = /\//u;
/** Windows' reserved device names, with any extension. */
const WINDOWS_RESERVED_NAMES = /^(?:con|prn|aux|clock\$|nul|lpt\d|com\d)(?:\..*)?$/iu;
/** The longest name most file systems take. */
const NAME_LIMIT = 255;

function trimEnd(text: string, character: string): string {
	let end = text.length;
	while (end > 0 && text[end - 1] === character) end -= 1;
	return text.slice(0, end);
}

/**
 * The name VS Code checks and creates from what was typed: without tabs at either end, and without
 * slashes, then backslashes, at its end.
 */
export function wellFormedExplorerName(value: string): string {
	let start = 0;
	while (start < value.length && value[start] === '\t') start += 1;
	return trimEnd(trimEnd(trimEnd(value.slice(start), '\t'), '/'), '\\');
}

/** VS Code's `isValidBasename`: whether one segment of a typed name can name a file or folder. */
function isValidName(name: string, windows: boolean): boolean {
	if (name.trim().length === 0) return false;
	if ((windows ? WINDOWS_INVALID_CHARACTERS : OTHER_INVALID_CHARACTERS).test(name)) return false;
	if (windows && WINDOWS_RESERVED_NAMES.test(name)) return false;
	if (name === '.' || name === '..') return false;
	// Windows takes no name that ends with a dot, or that starts or ends with whitespace.
	if (windows && (name.endsWith('.') || name.trim() !== name)) return false;
	return name.length <= NAME_LIMIT;
}

/**
 * VS Code's `validateFileName` over a typed name, which may name folders below the item's folder
 * with slashes: null when it can be used as it stands, else its message. The name is checked once
 * well formed; a name too long to show is cut at 255 characters.
 */
export function validateExplorerName(
	value: string,
	{ current, taken, windows }: ExplorerNameContext,
): ExplorerNameMessage | null {
	const name = wellFormedExplorerName(value);
	if (name.trim().length === 0) return { kind: 'empty' };
	if (name.startsWith('/') || name.startsWith('\\')) return { kind: 'slash' };
	if (name !== current && taken(name)) return { kind: 'exists', name };
	const segments = name.split(/[\\/]/u).filter((segment) => segment.length > 0);
	if (segments.some((segment) => !isValidName(segment, windows))) {
		const shown = name.length > NAME_LIMIT ? `${name.slice(0, NAME_LIMIT)}…` : name;
		return { kind: 'invalid', name: shown };
	}
	if (segments.some((segment) => /^\s|\s$/u.test(segment))) return { kind: 'whitespace' };
	return null;
}
