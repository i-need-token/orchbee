import type { TerminalBufferRow } from './buffer-rows';
import { normalizePermittedExternalTerminalUrl } from './normalizePermittedExternalTerminalUrl';
import type { TerminalOpenTarget } from './terminal-contracts';
import type { ILink, ILinkRange } from './types';

// Characters of one file or folder name. A path's other characters are its separators, a leading
// `~`, a drive's colon, a `file://` address's scheme, and spaces escaped with a backslash.
const NAME_CHARACTER = String.raw`[\p{L}\p{N}\p{M}_.@%+,-]`;
// An extension that starts with a letter ends a name that contains spaces: `1.2s` and `10.00` do not.
const NAMED_FILE_EXTENSION_REGEX = /^(?:\p{L}[\p{L}\p{N}]{1,6}|[ahcmo])$/u;
const BARE_FILE_REGEX = new RegExp(
	String.raw`^(?:\.(?=[\p{L}_])${NAME_CHARACTER}+|[\p{L}\p{N}\p{M}_@%+,-]${NAME_CHARACTER}*\.(?:[\p{L}\p{N}]{2,7}|[ahcmo]))$`,
	'u',
);
// A path token: names, separators and escaped spaces, with an optional leading `~`. Nothing follows
// the repetition, so a match never backtracks: scanning is linear in the text.
const PATH_TOKEN_REGEX = new RegExp(
	String.raw`~?(?:\\ (?=${NAME_CHARACTER})|${NAME_CHARACTER}|[\\/])+`,
	'gu',
);
// The line and column after a path: `:12:5`, `(12,5)` as tsc and MSBuild write it, and `#L12C5` as
// GitHub does. A range's end is read and left out. A name that goes on is none: `report(1).txt`.
const LOCATION_SUFFIX_REGEX = new RegExp(
	[
		String.raw`:(\d+)(?::(\d+))?`,
		String.raw`\((\d+)(?:(?:, ?|:)(\d+))?(?:-\d+|(?:, ?\d+){1,2})?\)(?![\\/]|\.[\p{L}\p{N}])`,
		String.raw`#L(\d+)(?:C(\d+))?(?:-L\d+(?:C\d+)?)?(?![\p{L}\p{N}_-])`,
	].join('|'),
	'uy',
);
// PowerShell's table identifies folders such as .git and prints a path-like date before the name.
const POWERSHELL_LISTING_PREFIX =
	/^\s*([d-])[arhsl-]{4,5}\s+\d{1,4}[-./]\d{1,2}[-./]\d{1,4}\s+\d{1,2}:\d{2}\s+/u;
// A quote opens a path only where no letter or digit precedes it, so an apostrophe does not.
const QUOTED_PATH_REGEX = /(?<![\p{L}\p{N}])(["'])([^"'\r\n]+)\1/gu;
// Where an unquoted path that contains spaces may end.
const SPACED_PATH_END_REGEX = /^[\s"'),:;!?\]}，。！？）】]$/u;
const TRAILING_URL_PUNCTUATION = '.,;!?';
const URL_CHARACTERS = String.raw`\w\-.~:/?#@!$&*+,;=%`;
const LETTERS = String.raw`\p{L}\p{M}\p{N}`;
// A host with a label that starts with a letter outside ASCII, `例子.测试`, or holds an accented one,
// `bücher.example`. Other letters after an ASCII label are words beside it: `https://example.com查看`.
const INTERNATIONAL_HOST = String.raw`(?:[\w-]+\.)*(?:(?!\p{ASCII})[${LETTERS}]|[\w-]+(?!\p{ASCII})[\p{Script=Latin}\p{M}])`;
const URL_REGEX = new RegExp(
	[
		String.raw`https?:\/\/(?=${INTERNATIONAL_HOST})${urlRun(URL_CHARACTERS + LETTERS)}`,
		String.raw`(?:https?:\/\/|mailto:|ftp:\/\/|ssh:\/\/|git:\/\/|tel:|magnet:|gemini:\/\/|gopher:\/\/|news:)${urlRun(URL_CHARACTERS)}`,
	].join('|'),
	'giu',
);
// Keep an address out of paths, SSH remotes, and other URLs. Only try this on rows containing @.
const EMAIL_REGEX =
	/(?<![\w.%+@/\\-])[\w%+-][\w.%+-]{0,63}@(?:[a-z\d](?:[a-z\d-]{0,61}[a-z\d])?\.)+[a-z]{2,63}(?![\w@:/\\-]|\.\w)/giu;

const URL_OR_EMAIL_REGEX = new RegExp(URL_REGEX.source + '|' + EMAIL_REGEX.source, 'giu');
// A hyperlink address's scheme. One letter is a drive, and digits after the colon are a line.
const ADDRESS_SCHEME_REGEX = /^[a-z][a-z\d+.-]+:(?!\d+(?::\d+)?$)/iu;
// The line a file address's fragment names, as GitHub and VS Code write it: `#L7C2`, `#7,2`.
const ADDRESS_LINE_REGEX = /^#L?(\d+)(?:[C,](\d+))?(?:-|$)/u;

/** The cell that draws one UTF-16 unit of a text, from its first column to its last. */
interface TerminalTextPosition {
	readonly endX: number;
	readonly x: number;
	readonly y: number;
}

export interface LogicalTerminalText {
	readonly positions: readonly TerminalTextPosition[];
	readonly rows: readonly TerminalBufferRow[];
	readonly text: string;
}

/**
 * The longest URL VS Code's terminal detects, 2,048 characters. A hovered row's links are read from
 * at least this many characters on each side of the rows they are complete for.
 */
const MAXIMUM_URL_LENGTH = 2048;
/** The longest path VS Code's terminal resolves against the file system, 1,024 characters. */
const MAXIMUM_PATH_LENGTH = 1024;

/** Links detected around one hovered row, and the rows for which they are complete. */
export interface TerminalRowLinksAround {
	/** The last row whose links are all complete. */
	readonly endRow: bigint;
	readonly links: readonly ILink[];
	/** The first row whose links are all complete. */
	readonly startRow: bigint;
}

interface TextClipping {
	/** The text starts inside a longer logical line, so its first word may be cut short. */
	readonly end: boolean;
	/** The text ends inside a longer logical line, so its last word may be cut short. */
	readonly start: boolean;
}

const UNCLIPPED: TextClipping = { end: false, start: false };

/**
 * Detect explicit, URL, and path links from one bounded contiguous logical-row window. A relative
 * path resolves from `currentDirectory`, the directory the shell reported, and stays relative
 * without one.
 */
export function detectTerminalRowLinks(
	rows: readonly TerminalBufferRow[],
	currentDirectory = '',
): readonly ILink[] {
	return detectLinks(rows, currentDirectory, UNCLIPPED);
}

/**
 * Detect the links around `row` in one logical line, as VS Code bounds its terminal's link context:
 * only the rows within the longest link's length of the hovered row are scanned, so recognition
 * costs the same on a logical line of any length. A partly scanned word at either end of the
 * scanned rows yields no link.
 */
export function detectTerminalRowLinksAround(
	rows: readonly TerminalBufferRow[],
	row: bigint,
	currentDirectory = '',
): TerminalRowLinksAround | undefined {
	const first = rows[0];
	const last = rows.at(-1);
	if (first === undefined || last === undefined) return undefined;
	let target = rows.findIndex((candidate) => candidate.index === row);
	if (target < 0) target = row < first.index ? 0 : rows.length - 1;
	const completeStart = rowReachedBefore(rows, target);
	const completeEnd = rowReachedAfter(rows, target);
	const scanStart = rowReachedBefore(rows, completeStart);
	const scanEnd = rowReachedAfter(rows, completeEnd);
	const clipping = { end: scanEnd < rows.length - 1, start: scanStart > 0 };
	return {
		endRow: (clipping.end ? rows[completeEnd] : last)?.index ?? last.index,
		links: detectLinks(rows.slice(scanStart, scanEnd + 1), currentDirectory, clipping),
		startRow: (clipping.start ? rows[completeStart] : first)?.index ?? first.index,
	};
}

/** The row that `MAXIMUM_URL_LENGTH` characters before row `index` begin in. */
function rowReachedBefore(rows: readonly TerminalBufferRow[], index: number): number {
	let reached = index;
	let characters = 0;
	while (reached > 0 && characters < MAXIMUM_URL_LENGTH) {
		reached -= 1;
		characters += rows[reached]?.text.length ?? 0;
	}
	return reached;
}

/** The row that `MAXIMUM_URL_LENGTH` characters after row `index` end in. */
function rowReachedAfter(rows: readonly TerminalBufferRow[], index: number): number {
	let reached = index;
	let characters = 0;
	while (reached < rows.length - 1 && characters < MAXIMUM_URL_LENGTH) {
		reached += 1;
		characters += rows[reached]?.text.length ?? 0;
	}
	return reached;
}

function detectLinks(
	rows: readonly TerminalBufferRow[],
	currentDirectory: string,
	clipping: TextClipping,
): readonly ILink[] {
	if (rows.length === 0) return [];
	const explicit = detectExplicitLinks(rows, currentDirectory);
	const logicalLines = buildLogicalTerminalTexts(rows);
	const urls: ILink[] = [];
	const paths: ILink[] = [];
	for (const [index, logical] of logicalLines.entries()) {
		const text = clipText(logical.text, {
			end: clipping.end && index === logicalLines.length - 1,
			start: clipping.start && index === 0,
		});
		const pathText = collectUrlLinks(logical, text, urls);
		for (const path of detectPathLinks(logical, pathText, currentDirectory)) paths.push(path);
	}
	return explicit.concat(withoutOverlaps(urls, explicit), withoutOverlaps(paths, explicit));
}

/** The text with a word cut short at a clipped end blanked, keeping every UTF-16 offset. */
function clipText(text: string, clipping: TextClipping): string {
	let start = 0;
	let end = text.length;
	if (clipping.start) {
		const space = text.search(/\s/u);
		start = space < 0 ? text.length : space;
	}
	if (clipping.end) {
		end = start;
		for (let index = text.length - 1; index >= start; index -= 1) {
			if (/\s/u.test(text.charAt(index))) {
				end = index + 1;
				break;
			}
		}
	}
	if (start === 0 && end === text.length) return text;
	if (end <= start) return ' '.repeat(text.length);
	return ' '.repeat(start) + text.slice(start, end) + ' '.repeat(text.length - end);
}

export function terminalLinkContains(link: ILink, column: number, row: number): boolean {
	const { start, end } = link.range;
	if (row < start.y || row > end.y) return false;
	if (start.y === end.y) return column >= start.x && column <= end.x;
	if (row === start.y) return column >= start.x;
	if (row === end.y) return column <= end.x;
	return true;
}

export function isPermittedExternalTerminalTarget(link: ILink): boolean {
	const target = link.target;
	return target?.kind === 'url' && normalizePermittedExternalTerminalUrl(target.url) !== null;
}

export function buildLogicalTerminalTexts(
	rows: readonly TerminalBufferRow[],
): readonly LogicalTerminalText[] {
	const logicalLines: LogicalTerminalText[] = [];
	let text = '';
	const positions: TerminalTextPosition[] = [];
	let logicalRows: TerminalBufferRow[] = [];
	for (const row of rows) {
		logicalRows.push(row);
		text += row.text;
		if (row.identityAscii) {
			for (let column = 0; column < row.text.length; column += 1) {
				positions.push({ endX: column, x: column, y: Number(row.index) });
			}
		} else {
			for (const [index, mapping] of row.mappings.entries()) {
				const next = row.mappings[index + 1];
				const value = row.text.slice(mapping.utf16Offset, next?.utf16Offset ?? row.text.length);
				for (let offset = 0; offset < value.length; offset += 1) {
					positions.push({
						endX: mapping.column + mapping.width - 1,
						x: mapping.column,
						y: Number(row.index),
					});
				}
			}
		}
		if (!row.wrap) {
			logicalLines.push({ positions: [...positions], rows: logicalRows, text });
			text = '';
			positions.length = 0;
			logicalRows = [];
		}
	}
	if (logicalRows.length > 0) logicalLines.push({ positions, rows: logicalRows, text });
	return logicalLines;
}

/** The cells that draw `length` UTF-16 units of the text from `index`; undefined outside it. */
export function logicalTextRange(
	{ positions }: LogicalTerminalText,
	index: number,
	length: number,
): ILinkRange | undefined {
	const start = positions[index];
	const end = positions[index + length - 1];
	if (start === undefined || end === undefined) return undefined;
	return { end: { x: end.endX, y: end.y }, start: { x: start.x, y: start.y } };
}

function detectExplicitLinks(
	rows: readonly TerminalBufferRow[],
	currentDirectory: string,
): readonly ILink[] {
	const links: ILink[] = [];
	let active:
		| {
				readonly target: string;
				readonly start: { readonly x: number; readonly y: number };
				end: { readonly x: number; readonly y: number };
		  }
		| undefined;
	const commit = (): void => {
		if (active === undefined) return;
		const target = explicitTerminalTarget(active.target, currentDirectory);
		if (target !== null) {
			links.push({
				activation: 'direct',
				range: { end: active.end, start: active.start },
				target,
				text: active.target,
			});
		}
		active = undefined;
	};
	for (const row of rows) {
		for (const cell of row.cells ?? []) {
			if (cell.width === 0) continue;
			if (cell.hyperlink === null) {
				commit();
				continue;
			}
			const start = { x: cell.column, y: Number(row.index) };
			const end = { x: cell.column + cell.width - 1, y: start.y };
			if (active?.target === cell.hyperlink && positionsTouch(active.end, start, rows)) {
				active.end = end;
				continue;
			}
			commit();
			active = { end, start, target: cell.hyperlink };
		}
	}
	commit();
	return links;
}

// Hide URL spans from the path matcher without shifting the terminal's UTF-16 offsets.
// In particular, "./file.png user@example.com" must leave the file and email independently active.
function collectUrlLinks(logical: LogicalTerminalText, text: string, urls: ILink[]): string {
	const pattern = text.includes('@') ? URL_OR_EMAIL_REGEX : URL_REGEX;
	let offset = 0;
	let pathText = '';
	for (const match of text.matchAll(pattern)) {
		const url = trimTrailing(match[0], TRAILING_URL_PUNCTUATION);
		const range = logicalTextRange(logical, match.index, url.length);
		if (!url || range === undefined) continue;
		const target = url.includes(':') ? url : 'mailto:' + url;
		const link: ILink = {
			activation: 'direct',
			range,
			target: { kind: 'url', url: target },
			text: url,
		};
		if (url.length <= MAXIMUM_URL_LENGTH && isPermittedExternalTerminalTarget(link)) {
			urls.push(link);
		}
		pathText += text.slice(offset, match.index) + ' '.repeat(url.length);
		offset = match.index + url.length;
	}
	return offset === 0 ? text : pathText + text.slice(offset);
}

function detectPathLinks(
	logical: LogicalTerminalText,
	text: string,
	currentDirectory: string,
): readonly ILink[] {
	const listing = POWERSHELL_LISTING_PREFIX.exec(text);
	if (listing?.[1] === 'd') return [];
	const offset = listing?.[0].length ?? 0;
	const links: ILink[] = [];
	const rowsByIndex = new Map(logical.rows.map((row) => [Number(row.index), row]));
	for (const match of detectPathTextMatches(text.slice(offset))) {
		if (match.original.length > MAXIMUM_PATH_LENGTH || isUncPath(match.pathText)) continue;
		const range = logicalTextRange(logical, offset + match.index, match.original.length);
		const pathText = decodeDisplayedPath(match.pathText, match.quoted);
		if (pathText && range !== undefined) {
			const row = rowsByIndex.get(range.start.y);
			const semantic = row?.cells?.find((cell) => cell.column === range.start.x)?.semanticContent;
			if (
				semantic !== 'prompt' ||
				pathText.startsWith('/') ||
				pathText.startsWith('~') ||
				isWindowsAbsolutePath(pathText)
			) {
				links.push({
					activation: 'direct',
					range,
					target: fileTarget(resolvePath(pathText, currentDirectory), match.line, match.column),
					text: match.original,
				});
			}
		}
	}
	return links;
}

interface PathTextMatch {
	readonly column: number | undefined;
	readonly index: number;
	readonly line: number | undefined;
	readonly original: string;
	readonly pathText: string;
	readonly quoted: 'double' | 'single' | 'unquoted';
}

/** Quoted paths, then unquoted paths outside them, in text order and never overlapping. */
function detectPathTextMatches(text: string): readonly PathTextMatch[] {
	const quoted = detectQuotedPathMatches(text);
	const matches = [...quoted];
	let next = 0;
	for (const match of detectUnquotedPathMatches(text)) {
		while (next < quoted.length && matchEnd(quoted[next]) <= match.index) next += 1;
		const blocker = quoted[next];
		if (blocker === undefined || blocker.index >= matchEnd(match)) matches.push(match);
	}
	return matches.sort((left, right) => left.index - right.index);
}

function matchEnd(match: PathTextMatch | undefined): number {
	return match === undefined ? 0 : match.index + match.original.length;
}

function detectQuotedPathMatches(text: string): PathTextMatch[] {
	const matches: PathTextMatch[] = [];
	for (const quoted of text.matchAll(QUOTED_PATH_REGEX)) {
		const inside = quoted[2] ?? '';
		const end = quoted.index + quoted[0].length;
		const after = readLocationSuffix(text, end);
		const located = after === undefined ? terminalPathLocation(inside) : null;
		const location = after ?? located;
		const pathText = located?.path ?? inside;
		if (looksLikeTerminalPath(pathText)) {
			matches.push({
				column: location?.column,
				index: quoted.index,
				line: location?.line,
				original: text.slice(quoted.index, after?.end ?? end),
				pathText,
				quoted: quoted[1] === '"' ? 'double' : 'single',
			});
		}
	}
	return matches;
}

/** One maximal run of path characters: names, separators, and escaped spaces. */
interface PathToken {
	readonly end: number;
	readonly start: number;
	readonly text: string;
}

/** The start of a path: one token, or the tokens a drive's or a `file:` address's colon joins. */
interface PathCandidate {
	readonly end: number;
	/** The next token after the candidate. */
	readonly next: number;
	readonly start: number;
}

/**
 * Unquoted paths, read token by token in one pass. A path ends at a space unless a backslash escapes
 * it. A path that starts at a root, a drive, `~/`, `./`, `../`, or `file://` may also contain single
 * spaces when it ends in a file name with an extension that starts with a letter; it ends at the
 * first such name, and no word after a space may start another path or an option.
 */
function detectUnquotedPathMatches(text: string): PathTextMatch[] {
	const tokens = Array.from(text.matchAll(PATH_TOKEN_REGEX), (match) => ({
		end: match.index + match[0].length,
		start: match.index,
		text: match[0],
	}));
	const matches: PathTextMatch[] = [];
	let index = 0;
	while (index < tokens.length) {
		const candidate = readPathCandidate(text, tokens, index);
		const spaced = readSpacedPath(text, tokens, candidate);
		const match = spaced?.match ?? readPlainPath(text, candidate);
		index = spaced?.next ?? candidate.next;
		if (match === null) continue;
		matches.push(match);
		const end = matchEnd(match);
		while ((tokens[index]?.start ?? end) < end) index += 1;
	}
	return matches;
}

function readPathCandidate(
	text: string,
	tokens: readonly PathToken[],
	index: number,
): PathCandidate {
	const token = tokens[index] ?? { end: 0, start: 0, text: '' };
	let end = token.end;
	let next = index + 1;
	const joined = (): PathToken | undefined => {
		const following = tokens[next];
		return text[end] === ':' && following?.start === end + 1 ? following : undefined;
	};
	let following = joined();
	if (/^[A-Za-z]$/u.test(token.text) && following !== undefined && isSeparator(following.text[0])) {
		end = following.end;
		next += 1;
	} else if (token.text === 'file' && following?.text.startsWith('//') === true) {
		end = following.end;
		next += 1;
		// A drive in a `file:` address: `file:///C:/a`.
		following = joined();
		if (/[\\/][A-Za-z]$/u.test(text.slice(token.start, end)) && isSeparator(following?.text[0])) {
			end = following?.end ?? end;
			next += 1;
		}
	}
	return { end, next, start: token.start };
}

/** The path one candidate names without spaces; null where it names none. */
function readPlainPath(text: string, candidate: PathCandidate): PathTextMatch | null {
	let start = candidate.start;
	let body = text.slice(start, candidate.end);
	if (!containsSeparator(body) && body.startsWith('..')) {
		// Dots before a name are an ellipsis, not part of it: `...main.ts`.
		const dots = body.length - body.replace(/^\.+/u, '').length;
		start += dots;
		body = body.slice(dots);
	}
	const length = trimmedPathLength(body);
	const pathText = body.slice(0, length);
	if (!isPlainPath(pathText)) return null;
	const location = length === body.length ? readLocationSuffix(text, candidate.end) : undefined;
	return {
		column: location?.column,
		index: start,
		line: location?.line,
		original: text.slice(start, location?.end ?? start + length),
		pathText,
		quoted: 'unquoted',
	};
}

function isPlainPath(path: string): boolean {
	if (path === '') return false;
	if (path.startsWith('file://')) return /^file:\/\/[^\\/]*[\\/]./u.test(path);
	if (path.startsWith('~') && !isSeparator(path[1])) return false;
	if (containsSeparator(path)) return true;
	return BARE_FILE_REGEX.test(path.replaceAll('\\ ', '_'));
}

/** A path with spaces that starts at `candidate`, and the token after it; null for none. */
function readSpacedPath(
	text: string,
	tokens: readonly PathToken[],
	candidate: PathCandidate,
): { readonly match: PathTextMatch; readonly next: number } | null {
	const first = text.slice(candidate.start, candidate.end);
	if (
		text[candidate.start - 1] === ':' ||
		text[candidate.end] !== ' ' ||
		!/^(?:file:\/\/|[A-Za-z]:[\\/]|~[\\/]|\.{1,2}[\\/]|\/(?!\/))/u.test(first) ||
		trimmedPathLength(first) !== first.length ||
		isSeparator(first.at(-1)) ||
		endsWithNamedFile(first)
	) {
		return null;
	}
	let end = candidate.end;
	let next = candidate.next;
	while (text[end] === ' ') {
		const token = tokens[next];
		if (
			token === undefined ||
			token.start !== end + 1 ||
			/^(?:[-~\\/]|\.{1,2}[\\/])/u.test(token.text)
		) {
			return null;
		}
		end = token.end;
		next += 1;
		const length = trimmedPathLength(token.text);
		if (endsWithNamedFile(token.text.slice(0, length))) {
			const location = length === token.text.length ? readLocationSuffix(text, end) : undefined;
			const pathEnd = token.start + length;
			const after = location?.end ?? end;
			if (after < text.length && !SPACED_PATH_END_REGEX.test(text.charAt(after))) return null;
			return {
				match: {
					column: location?.column,
					index: candidate.start,
					line: location?.line,
					original: text.slice(candidate.start, location?.end ?? pathEnd),
					pathText: text.slice(candidate.start, pathEnd),
					quoted: 'unquoted',
				},
				next,
			};
		}
		if (length !== token.text.length) return null;
	}
	return null;
}

/** Whether a path's last name has an extension that starts with a letter, as `Photo.png` does. */
function endsWithNamedFile(path: string): boolean {
	const name = path.slice(lastSeparatorIndex(path) + 1);
	const dot = name.lastIndexOf('.');
	return dot > 0 && NAMED_FILE_EXTENSION_REGEX.test(name.slice(dot + 1));
}

function readLocationSuffix(
	text: string,
	index: number,
):
	| { readonly column: number | undefined; readonly end: number; readonly line: number }
	| undefined {
	LOCATION_SUFFIX_REGEX.lastIndex = index;
	const suffix = LOCATION_SUFFIX_REGEX.exec(text);
	const line = parseOptionalPositiveInteger(suffix?.[1] ?? suffix?.[3] ?? suffix?.[5]);
	if (suffix === null || line === undefined) return undefined;
	return {
		column: parseOptionalPositiveInteger(suffix[2] ?? suffix[4] ?? suffix[6]),
		end: index + suffix[0].length,
		line,
	};
}

/** The length of a path without its trailing separators and sentence punctuation. */
function trimmedPathLength(path: string): number {
	let end = path.length;
	while (end > 0 && isSeparator(path[end - 1])) end -= 1;
	const kept = path.slice(Math.max(0, end - 3), end);
	if (kept.endsWith('..') || /(?:^|[\\/])\.$/u.test(kept)) {
		return end;
	}
	while (end > 0 && (path[end - 1] === '.' || path[end - 1] === ',')) end -= 1;
	while (end > 0 && isSeparator(path[end - 1])) end -= 1;
	return end;
}

/**
 * One or more of `characters`, with brackets only in pairs, at most one pair inside another, so that
 * a bracket around an address stays outside it.
 */
function urlRun(characters: string): string {
	const character = `[${characters}]`;
	const inside = String.raw`(?:${character}|\(${character}*\)|\[${character}*\])*`;
	return String.raw`(?:${character}|\(${inside}\)|\[${inside}\])+`;
}

function trimTrailing(text: string, characters: string): string {
	let end = text.length;
	while (end > 0 && characters.includes(text.charAt(end - 1))) end -= 1;
	return text.slice(0, end);
}

function isSeparator(character: string | undefined): boolean {
	return character === '/' || character === '\\';
}

/** Whether a path has a separator; a backslash before a space escapes it instead. */
function containsSeparator(path: string): boolean {
	return lastSeparatorIndex(path) >= 0;
}

function lastSeparatorIndex(path: string): number {
	for (let index = path.length - 1; index >= 0; index -= 1) {
		const character = path[index];
		if (character === '/' || (character === '\\' && path[index + 1] !== ' ')) return index;
	}
	return -1;
}

/** A Windows network path, `\\server\share\…`, which the file sessions do not open. */
function isUncPath(path: string): boolean {
	return path.startsWith('\\\\');
}

function looksLikeTerminalPath(value: string): boolean {
	return (
		value.startsWith('file://') ||
		value.startsWith('/') ||
		value.startsWith('~/') ||
		value.startsWith('./') ||
		value.startsWith('../') ||
		isWindowsAbsolutePath(value) ||
		value.includes('/') ||
		value.includes('\\') ||
		BARE_FILE_REGEX.test(value)
	);
}

function decodeDisplayedPath(value: string, quoted: PathTextMatch['quoted']): string {
	if (quoted === 'single' || isWindowsAbsolutePath(value)) return value;
	return value.replaceAll(/\\([ \\"'])/gu, '$1');
}

function parseOptionalPositiveInteger(value: string | undefined): number | undefined {
	if (value === undefined) return undefined;
	const parsed = Number(value);
	return Number.isSafeInteger(parsed) && parsed > 0 ? parsed : undefined;
}

/** The path and the location `value` ends with; null for no location. */
function terminalPathLocation(
	value: string,
): { readonly column: number | undefined; readonly line: number; readonly path: string } | null {
	for (const { index } of value.matchAll(/[:(#]/gu)) {
		const location = readLocationSuffix(value, index);
		if (location?.end !== value.length) continue;
		const path = value.slice(0, index);
		return looksLikeTerminalPath(path)
			? { column: location.column, line: location.line, path }
			: null;
	}
	return null;
}

function positionsTouch(
	previous: { readonly x: number; readonly y: number },
	next: { readonly x: number; readonly y: number },
	rows: readonly TerminalBufferRow[],
): boolean {
	if (previous.y === next.y) return next.x === previous.x + 1;
	const previousRow = rows.find((row) => Number(row.index) === previous.y);
	return next.y === previous.y + 1 && previousRow?.wrap === true;
}

function comparePoints(
	left: { readonly x: number; readonly y: number },
	right: { readonly x: number; readonly y: number },
): number {
	return left.y === right.y ? left.x - right.x : left.y - right.y;
}

/**
 * The candidates that overlap none of the blockers. Both are in text order and neither overlaps
 * itself, so one pass decides.
 */
export function withoutOverlaps<T extends { readonly range: ILinkRange }>(
	candidates: readonly T[],
	blockers: readonly { readonly range: ILinkRange }[],
): T[] {
	const kept: T[] = [];
	let next = 0;
	for (const candidate of candidates) {
		while (
			next < blockers.length &&
			comparePoints(blockers[next]?.range.end ?? candidate.range.start, candidate.range.start) < 0
		) {
			next += 1;
		}
		const blocker = blockers[next];
		if (blocker === undefined || comparePoints(blocker.range.start, candidate.range.end) > 0) {
			kept.push(candidate);
		}
	}
	return kept;
}

function resolvePath(path: string, currentDirectory: string): string {
	if (path.startsWith('file://')) {
		return fileUrlPath(path) ?? path;
	}
	const directory = reportedDirectory(currentDirectory);
	if (
		path.startsWith('/') ||
		path.startsWith('~') ||
		isWindowsAbsolutePath(path) ||
		directory === null
	) {
		return normalizePath(path);
	}
	return normalizePath(`${directory}/${path}`);
}

/** The directory a shell reported, as VS Code reads OSC 7: a `file:` address gives its path. Null for none. */
function reportedDirectory(currentDirectory: string): string | null {
	if (!currentDirectory.startsWith('file://')) {
		return currentDirectory === '' ? null : currentDirectory;
	}
	return fileUrlPath(currentDirectory);
}

function normalizePath(path: string): string {
	const unified = path.replaceAll('\\', '/');
	const drive = unified.match(/^([A-Za-z]:)\//u)?.[1];
	const absolute = unified.startsWith('/') || drive !== undefined;
	const remainder = drive ? unified.slice(drive.length + 1) : unified;
	const parts: string[] = [];
	for (const part of remainder.split('/')) {
		if (!part || part === '.') continue;
		if (part === '..' && parts.length > 0 && parts.at(-1) !== '..') parts.pop();
		else if (part !== '..' || !absolute) parts.push(part);
	}
	let prefix = '';
	if (drive !== undefined) prefix = `${drive}/`;
	else if (absolute) prefix = '/';
	const normalized = `${prefix}${parts.join('/')}`;
	if (normalized) return normalized;
	if (drive) return `${drive}/`;
	return absolute ? '/' : '.';
}

function isWindowsAbsolutePath(path: string): boolean {
	return /^[A-Za-z]:[\\/]/u.test(path);
}

function normalizeFileUrlPath(path: string): string {
	return /^\/[A-Za-z]:\//u.test(path) ? path.slice(1) : path;
}

/**
 * What a hyperlink's address opens; null where Orchbee opens nothing for it, which leaves the text
 * under the link to be read as any other text. An address without a scheme is a path, as Claude Code
 * links a file its reply names in Markdown: `[a.ts:7](src/a.ts#L7)`.
 */
function explicitTerminalTarget(
	address: string,
	currentDirectory: string,
): TerminalOpenTarget | null {
	if (normalizePermittedExternalTerminalUrl(address) !== null) return { kind: 'url', url: address };
	const named = address.replace(/#[^#\\/]*$/u, '');
	const fragment = ADDRESS_LINE_REGEX.exec(address.slice(named.length));
	const line = parseOptionalPositiveInteger(fragment?.[1]);
	const column = parseOptionalPositiveInteger(fragment?.[2]);
	if (named.startsWith('file:')) {
		const path = fileUrlPath(named);
		return path === null ? null : fileTarget(resolvePath(path, currentDirectory), line, column);
	}
	const location = terminalPathLocation(named);
	const path = decodePercentEscapes(location?.path ?? named);
	if (
		path === '' ||
		path.length > MAXIMUM_PATH_LENGTH ||
		ADDRESS_SCHEME_REGEX.test(named) ||
		/^(?:\\\\|\/\/)/u.test(path)
	) {
		return null;
	}
	return fileTarget(
		resolvePath(path, currentDirectory),
		line ?? location?.line,
		column ?? location?.column,
	);
}

function fileTarget(
	path: string,
	line: number | undefined,
	column: number | undefined,
): TerminalOpenTarget {
	return {
		kind: 'file',
		path,
		...(line === undefined ? {} : { line }),
		...(column === undefined ? {} : { column }),
	};
}

function decodePercentEscapes(path: string): string {
	try {
		return decodeURIComponent(path);
	} catch {
		return path;
	}
}

/**
 * The decoded path a `file:` address names; null for anything else. The machine it names is taken
 * for the terminal's own, as VS Code takes it for `ls --hyperlink`: programs name the machine they
 * run on, as `ls`, bash and zsh always do, and Windows prompts often.
 */
function fileUrlPath(value: string): string | null {
	try {
		const url = new URL(value);
		if (url.protocol !== 'file:') return null;
		return normalizeFileUrlPath(decodeURIComponent(url.pathname));
	} catch {
		return null;
	}
}
