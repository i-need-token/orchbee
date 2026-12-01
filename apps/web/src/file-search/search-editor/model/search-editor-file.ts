import type { FileTabSearch } from '../../../file-overlay';
import { DEFAULT_SEARCH_EDITOR_CONFIG, searchNeedsDetails } from './search-editor-config';

const LINE_BREAK = /\r?\n/u;

/** The query on one line, as VS Code escapes it. */
function escapeQuery(query: string): string {
	return query.replaceAll('\\', '\\\\').replaceAll('\n', '\\n');
}

/** An escaped query; a backslash that escapes nothing, which VS Code refuses, stays as it is. */
function unescapeQuery(text: string): string {
	return text.replaceAll(/\\([\\n])/gu, (_escape, escaped: string) =>
		escaped === 'n' ? '\n' : '\\',
	);
}

/** The lines at the head of a search editor's file, as VS Code writes them. */
function headLines(config: FileTabSearch): string[] {
	const lines = [`# Query: ${escapeQuery(config.pattern)}`];
	const flags = [
		config.caseSensitive ? 'CaseSensitive' : null,
		config.wholeWord ? 'WordMatch' : null,
		config.regex ? 'RegExp' : null,
		config.only === 'open-editors' ? 'OpenEditors' : null,
		config.useExcludeSettings ? null : 'IgnoreExcludeSettings',
	].filter((flag) => flag !== null);
	if (flags.length > 0) lines.push(`# Flags: ${flags.join(' ')}`);
	if (config.includes !== '') lines.push(`# Including: ${config.includes}`);
	if (config.excludes !== '') lines.push(`# Excluding: ${config.excludes}`);
	if (config.contextLines !== 0) lines.push(`# ContextLines: ${config.contextLines}`);
	return lines;
}

function readHead(lines: readonly string[]): FileTabSearch {
	const config = { ...DEFAULT_SEARCH_EDITOR_CONFIG };
	for (const line of lines) {
		const [, key, value] = /^# ([^:]*): (.*)$/u.exec(line) ?? [];
		if (key === undefined || value === undefined) continue;
		switch (key) {
			case 'ContextLines': {
				const count = Number(value);
				config.contextLines = Number.isInteger(count) ? Math.max(count, 0) : 0;
				break;
			}
			case 'Excluding':
				config.excludes = value;
				break;
			case 'Flags':
				config.caseSensitive = value.includes('CaseSensitive');
				config.only = value.includes('OpenEditors') ? 'open-editors' : null;
				config.regex = value.includes('RegExp');
				config.useExcludeSettings = !value.includes('IgnoreExcludeSettings');
				config.wholeWord = value.includes('WordMatch');
				break;
			case 'Including':
				config.includes = value;
				break;
			case 'Query':
				config.pattern = unescapeQuery(value);
				break;
			default:
		}
	}
	return { ...config, showDetails: searchNeedsDetails(config) };
}

/** The name VS Code suggests for a search editor's file: its query, less what no file name holds. */
export function searchEditorFileName({ pattern }: FileTabSearch): string {
	return `${pattern.replaceAll(/[^\w \-_]+/gu, '_') || 'Search'}.code-search`;
}

/**
 * A `.code-search` file's text: VS Code's head, which says what the results were searched for, an
 * empty line, and the results, whose line ending the head takes.
 */
export function writeSearchEditorFile(config: FileTabSearch, results: string): string {
	const lineBreak = results.includes('\r\n') ? '\r\n' : '\n';
	return [...headLines(config), '', results].join(lineBreak);
}

/** What a `.code-search` file's text holds, its results from the line after its first empty one on. */
export function readSearchEditorFile(text: string): {
	readonly config: FileTabSearch;
	readonly results: string;
} {
	const head: string[] = [];
	let rest = text;
	for (;;) {
		const end = LINE_BREAK.exec(rest);
		if (end === null) {
			if (rest !== '') head.push(rest);
			return { config: readHead(head), results: '' };
		}
		const line = rest.slice(0, end.index);
		rest = rest.slice(end.index + end[0].length);
		if (line === '') return { config: readHead(head), results: rest };
		head.push(line);
	}
}
