import { escapeRegExp } from './escapeRegExp';

/** Any slash or backslash, which VS Code's globs treat as a path separator on every platform. */
const PATH = '[/\\\\]';
const NO_PATH = '[^/\\\\]';
const GLOBSTAR = '**';

/** One star matches within a segment; two match any segments, as VS Code's globs read them. */
function stars(count: 1 | 2, last = false): string {
	if (count === 1) return `${NO_PATH}*?`;
	return `(?:${PATH}|${NO_PATH}+${PATH}${last ? `|${PATH}${NO_PATH}+` : ''})*?`;
}

/** VS Code's `escapeGlobPattern`: a glob that matches the path's own characters. */
export function escapeSearchGlob(path: string): string {
	return path.replaceAll(/[?*[\]]/gu, '[$&]');
}

/** Splits a glob at `separator`, except inside braces and brackets, dropping an empty end. */
export function splitSearchGlobs(pattern: string, separator: string): string[] {
	const parts: string[] = [];
	let braces = false;
	let brackets = false;
	let part = '';
	for (const character of pattern) {
		if (character === separator && !braces && !brackets) {
			parts.push(part);
			part = '';
			continue;
		}
		if (character === '{') braces = true;
		else if (character === '}') braces = false;
		else if (character === '[') brackets = true;
		else if (character === ']') brackets = false;
		part += character;
	}
	if (part !== '') parts.push(part);
	return parts;
}

/** The regular expression source VS Code's `parseRegExp` writes for a glob. */
function globSource(pattern: string): string {
	if (pattern === '') return '';
	const segments = splitSearchGlobs(pattern, '/');
	if (segments.every((segment) => segment === GLOBSTAR)) return '.*';
	let source = '';
	let afterGlobstar = false;
	for (const [index, segment] of segments.entries()) {
		if (segment === GLOBSTAR) {
			if (!afterGlobstar) source += stars(2, index === segments.length - 1);
			afterGlobstar = true;
			continue;
		}
		let braces = false;
		let braced = '';
		let brackets = false;
		let bracketed = '';
		for (const character of segment) {
			if (braces && character !== '}') {
				braced += character;
				continue;
			}
			// `]` is a member only first in its brackets.
			if (brackets && (character !== ']' || bracketed === '')) {
				if (character === '-') bracketed += character;
				else if ((character === '^' || character === '!') && bracketed === '') bracketed += '^';
				else if (character !== '/') bracketed += escapeRegExp(character);
				continue;
			}
			if (character === '{') braces = true;
			else if (character === '[') brackets = true;
			else if (character === '}') {
				const choices = splitSearchGlobs(braced, ',').map(globSource);
				source += `(?:${choices.join('|')})`;
				braces = false;
				braced = '';
			} else if (character === ']') {
				source += `[${bracketed}]`;
				brackets = false;
				bracketed = '';
			} else if (character === '?') source += NO_PATH;
			else if (character === '*') source += stars(1);
			else source += escapeRegExp(character);
		}
		// The separator stays unless only a globstar follows, so `some/**/*.js` misses `something`.
		const next = segments[index + 1];
		if (next !== undefined && (next !== GLOBSTAR || index + 2 < segments.length)) source += PATH;
		afterGlobstar = false;
	}
	return source;
}

/**
 * Whether a path matches any of the globs, as VS Code's `glob.match` decides it for an expression
 * of them: each glob trimmed and read as `parseRegExp` reads it, against the whole path. A glob no
 * regular expression can hold matches nothing.
 */
export function compileSearchGlobs(
	patterns: readonly string[],
	ignoreCase: boolean,
): (path: string) => boolean {
	const expressions: RegExp[] = [];
	for (const pattern of patterns) {
		const trimmed = pattern.trim();
		if (trimmed === '') continue;
		try {
			expressions.push(new RegExp(`^${globSource(trimmed)}$`, ignoreCase ? 'iu' : 'u'));
		} catch {
			// VS Code's parsed pattern matches nothing then.
		}
	}
	return (path) => expressions.some((expression) => expression.test(path));
}
