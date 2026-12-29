import { WorkbenchWebContentFileUrlSchema } from '@orchbee/workbench-client-protocol';

/** A file as somebody wrote it down: its page's address, or null where no page opens it. */
interface WrittenFile {
	readonly url: string | null;
}

/** The scheme written out, before what a browser reads as a path; `file:notes.html` names no file. */
const WRITTEN_FILE = /^file:([/\\].*)$/isu;
const DRIVE = /^[A-Za-z]:$/u;
const DRIVE_ROOT = /^[A-Za-z]:[/\\]/u;
/** What Windows puts before a path that programs take as it stands. */
const VERBATIM = '\\\\?\\';
/** The characters of a file's name that an address writes as escapes. */
const OUTSIDE_A_PATH = '"#%<>?\\^`{}';

/** `text` with every byte outside printable ASCII, and every character of `reserved`, as an escape. */
function encoded(text: string, reserved: string): string {
	let out = '';
	for (const byte of new TextEncoder().encode(text)) {
		const character = String.fromCodePoint(byte);
		out +=
			byte > 0x20 && byte < 0x7f && !reserved.includes(character)
				? character
				: `%${byte.toString(16).toUpperCase().padStart(2, '0')}`;
	}
	return out;
}

/** The path of an address with its escapes kept, and a `%` that begins none as an escape itself. */
function withEscapes(path: string): string {
	return path
		.split(/(%[\dA-Fa-f]{2})/u)
		.map((piece, index) => (index % 2 === 1 ? piece : encoded(piece, OUTSIDE_A_PATH)))
		.join('');
}

/** An address's query and fragment, with the `?` and `#` that begin them, as a browser writes them. */
function queryAndFragment(tail: string): string {
	const at = tail.indexOf('#');
	const query = at < 0 ? tail : tail.slice(0, at);
	return encoded(query, '"<>\'') + encoded(tail.slice(query.length), '"<>`');
}

/**
 * What follows the first slash of a file's address, with its `.` and `..` segments resolved as a
 * browser resolves them: neither the root nor a drive has a folder above it.
 */
function withoutDotSegments(path: string): string {
	const segments: string[] = [];
	let endsInFolder = false;
	for (const segment of path.split('/')) {
		const plain = segment.toLowerCase().replaceAll('%2e', '.');
		endsInFolder = plain === '.' || plain === '..';
		if (!endsInFolder) segments.push(segment);
		else if (plain === '..' && !(segments.length === 1 && DRIVE.test(segments[0] ?? ''))) {
			segments.pop();
		}
	}
	if (endsInFolder) segments.push('');
	return segments.join('/');
}

/** The address of a path that begins with a slash; null where it holds what no page opens. */
function address(path: string, tail: string): string | null {
	const url = `file:///${withoutDotSegments(path.slice(1))}${tail}`;
	return WorkbenchWebContentFileUrlSchema.safeParse(url).success ? url : null;
}

/** The address of what follows `file:`; null where it names a computer, whose share it would ask. */
function writtenAddress(rest: string): string | null {
	const at = rest.search(/[?#]/u);
	const place = (at < 0 ? rest : rest.slice(0, at)).replaceAll('\\', '/');
	const [, host, path] = /^\/\/([^/]*)(\/.*)?$/su.exec(place) ?? [null, '', place];
	if (path === undefined || (host !== '' && host?.toLowerCase() !== 'localhost')) return null;
	return address(withEscapes(path), at < 0 ? '' : queryAndFragment(rest.slice(at)));
}

/**
 * The file a text names as people write one down, read as the command line reads it: an address with
 * `file`, or an absolute path, whose every character stands for itself, also between the double quotes
 * Windows copies one with. Null for a text that names no file.
 */
export function readWrittenFile(text: string): WrittenFile | null {
	const rest = WRITTEN_FILE.exec(text)?.[1];
	if (rest !== undefined) return { url: writtenAddress(rest) };
	const path = /^"(.*)"$/su.exec(text)?.[1] ?? text;
	if (DRIVE_ROOT.test(path)) {
		return { url: address(`/${encoded(path.replaceAll('\\', '/'), OUTSIDE_A_PATH)}`, '') };
	}
	return path.startsWith('/') ? { url: address(encoded(path, OUTSIDE_A_PATH), '') } : null;
}

/** The address of a file by its path as a file session names it; null where no page opens it. */
export function webPageFileAddress(path: string): string | null {
	return (
		readWrittenFile(path.startsWith(VERBATIM) ? path.slice(VERBATIM.length) : path)?.url ?? null
	);
}
