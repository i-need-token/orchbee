/**
 * The path of the file a web page shows, mirrored from `WebContentFileUrl::path` in the Rust
 * Workbench protocol. Both bindings consume
 * `schemas/workbench/v1/web-content-file-url-conformance-v1.json`, so every client shows the same
 * path for an address.
 */

const SCHEME = 'file:///';

/** The escapes of one character as UTF-8 writes it, else one escape alone. */
const ESCAPES =
	/%[0-7][\da-f]|%[cd][\da-f]%[89ab][\da-f]|%e[\da-f](?:%[89ab][\da-f]){2}|%f[0-7](?:%[89ab][\da-f]){3}|%[\da-f]{2}/giu;

/** Characters that break a line, control a terminal or turn the direction of the text beside them. */
const UNSHOWABLE = /[\p{Cc}\u2028\u2029\u061c\u200e\u200f\u202a-\u202e\u2066-\u2069\ufeff]/u;

function shown(escapes: string): string {
	let character: string;
	try {
		character = decodeURIComponent(escapes);
	} catch {
		// Bytes that are no text.
		return escapes.toUpperCase();
	}
	return UNSHOWABLE.test(character) ? escapes.toUpperCase() : character;
}

/**
 * The path as the file's machine writes it, without the address's query and fragment:
 * `/home/me/index.html`, or `C:\site\index.html` where the path begins with a drive. An escape stays
 * one where it stands for bytes that are no text or for a character that would not show as itself.
 *
 * @param fileUrl An address `WorkbenchWebContentFileUrlSchema` admits.
 */
export function webContentFilePath(fileUrl: string): string {
	const path = fileUrl
		.slice(SCHEME.length)
		.replace(/[?#].*$/u, '')
		.replace(ESCAPES, shown);
	return /^[a-z]:(?:\/|$)/iu.test(path) ? path.replaceAll('/', '\\') : `/${path}`;
}
