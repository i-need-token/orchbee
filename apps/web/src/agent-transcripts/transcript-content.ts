import { z } from 'zod';

import type { ConversationContent, ConversationText } from '../agent-conversation-model';
import { readJsonlLine } from './jsonl-lines';

/**
 * How a token turns the value it names into what the view shows: the text as it is, any value as
 * indented JSON, Claude Code's patch hunks as a unified diff, a new file as a diff that adds every
 * line, a replacement as a diff of its two texts, Antigravity's message without the tags around it
 * or its tool output without its time lines, an image as a `data:` address, the record itself, or
 * the line as the file has it.
 */
export type ContentMode =
	| 'agy-message'
	| 'agy-output'
	| 'created'
	| 'image'
	| 'json'
	| 'line'
	| 'patch'
	| 'record'
	| 'replace'
	| 'text';

/** Where content is in a transcript: a line's bytes, the path to a value in it, and its mode. */
export interface ContentLocation {
	readonly end: number;
	readonly mode: ContentMode;
	readonly path: readonly (number | string)[];
	readonly start: number;
}

/** How much of a text a model holds before the rest is read when someone asks for it. */
export interface TextLimits {
	/** The longest text held whole, in UTF-16 code units. */
	readonly inline: number;
	/** How much of the start a longer text keeps. */
	readonly head: number;
	/** How much of the end a longer text keeps, where the view shows its last lines. */
	readonly tail?: number;
}

const MODES: ReadonlySet<string> = new Set<ContentMode>([
	'agy-message',
	'agy-output',
	'created',
	'image',
	'json',
	'line',
	'patch',
	'record',
	'replace',
	'text',
]);

/** The most of a record or line the view shows, in UTF-16 code units. */
const RECORD_LIMIT = 100_000;

const LINE_BREAK = /\r?\n/u;
const LAST_LINE_BREAK = /\r?\n$/u;

function isContentMode(value: string): value is ContentMode {
	return MODES.has(value);
}

/** What a model carries to name content it does not hold. */
export function encodeContentToken({ end, mode, path, start }: ContentLocation): string {
	return `${String(start)}:${String(end)}:${mode}:${JSON.stringify(path)}`;
}

/** The location a token names; null for a token no transcript wrote. */
function decodeContentToken(token: string): ContentLocation | null {
	const match = /^(\d+):(\d+):([a-z-]+):(\[.*\])$/su.exec(token);
	if (match === null) return null;
	const [, start = '', end = '', mode = '', pathText = '[]'] = match;
	if (!isContentMode(mode)) return null;
	let parsed: unknown;
	try {
		parsed = JSON.parse(pathText);
	} catch {
		return null;
	}
	if (!Array.isArray(parsed)) return null;
	const path: (number | string)[] = [];
	for (const key of parsed) {
		if (typeof key !== 'number' && typeof key !== 'string') return null;
		path.push(key);
	}
	return { end: Number(end), mode, path, start: Number(start) };
}

/**
 * A copy of a text that holds no more than itself. An engine keeps a slice as a view onto the string
 * it was cut from, so the few hundred characters a conversation keeps of each long output would keep
 * every output whole until the read ends; a string joined to another and cut again is copied out.
 */
function detached(text: string): string {
	return ` ${text}`.slice(1);
}

/** Text to show, held whole while it is short and otherwise read from its location when asked. */
export function conversationText(
	text: string,
	location: ContentLocation,
	limits: TextLimits,
): ConversationText {
	if (text.length <= limits.inline) return { kind: 'inline', text: detached(text) };
	const tail = limits.tail === undefined ? null : detached(text.slice(-limits.tail));
	return {
		kind: 'deferred',
		length: text.length,
		preview: detached(text.slice(0, limits.head)),
		reference: { token: encodeContentToken(location) },
		tail,
	};
}

/** Text a reader wrote itself, which it always holds whole. */
export function inlineText(text: string): ConversationText {
	return { kind: 'inline', text };
}

/** A value's member by its key or index; undefined where it has none. */
function memberOf(value: unknown, key: number | string): unknown {
	if (typeof key === 'number') return Array.isArray(value) ? value[key] : undefined;
	if (typeof value !== 'object' || value === null || Array.isArray(value)) return undefined;
	return Object.hasOwn(value, key) ? Reflect.get(value, key) : undefined;
}

/** The value at a path in a parsed line. */
function valueAt(root: unknown, path: readonly (number | string)[]): unknown {
	let value = root;
	for (const key of path) value = memberOf(value, key);
	return value;
}

const textBlock = z.object({ text: z.string(), type: z.literal('text') });
const imageBlock = z.object({
	source: z.object({ data: z.string(), media_type: z.string(), type: z.literal('base64') }),
	type: z.literal('image'),
});
const typedBlock = z.object({ type: z.string() });

/**
 * What a value reads as: a string as it is, and of blocks the text of each, any other block standing
 * as its type in brackets.
 */
export function plainText(value: unknown): string {
	if (typeof value === 'string') return value;
	if (!Array.isArray(value)) {
		return value === undefined || value === null ? '' : JSON.stringify(value);
	}
	return value
		.map((block: unknown) => {
			const text = textBlock.safeParse(block);
			if (text.success) return text.data.text;
			const typed = typedBlock.safeParse(block);
			return typed.success ? `[${typed.data.type}]` : '';
		})
		.join('\n');
}

const patchHunk = z.object({
	lines: z.array(z.string()),
	newLines: z.number(),
	newStart: z.number(),
	oldLines: z.number(),
	oldStart: z.number(),
});

/** Patch hunks, as Claude Code records an edit, written as a unified diff without file headers. */
export function patchText(value: unknown): string {
	const hunks = z.array(patchHunk).safeParse(value);
	if (!hunks.success) return '';
	return hunks.data
		.map(({ lines, newLines, newStart, oldLines, oldStart }) => {
			const header = `@@ -${String(oldStart)},${String(oldLines)} +${String(newStart)},${String(newLines)} @@`;
			return [header, ...lines].join('\n');
		})
		.join('\n');
}

function markedLines(text: string, mark: '+' | '-'): string[] {
	if (text === '') return [];
	return text
		.replace(LAST_LINE_BREAK, '')
		.split(LINE_BREAK)
		.map((line) => `${mark}${line}`);
}

/** A new file's content as a diff that adds each of its lines. */
export function createdText(content: string): string {
	const added = markedLines(content, '+');
	if (added.length === 0) return '';
	return [`@@ -0,0 +1,${String(added.length)} @@`, ...added].join('\n');
}

const replacement = z.union([
	z.object({ new_string: z.string(), old_string: z.string() }),
	z.object({ Replacement: z.string(), Target: z.string() }),
]);

/** A replacement of one text by another, as an edit records it, written as a diff of the two. */
export function replacementText(value: unknown): string {
	const parsed = replacement.safeParse(value);
	if (!parsed.success) return '';
	const [before, after] =
		'old_string' in parsed.data
			? [parsed.data.old_string, parsed.data.new_string]
			: [parsed.data.Target, parsed.data.Replacement];
	const removed = markedLines(before, '-');
	const added = markedLines(after, '+');
	const header = `@@ -1,${String(removed.length)} +1,${String(added.length)} @@`;
	return [header, ...removed, ...added].join('\n');
}

const HUNK_HEADER = /^@@ -\d+(?:,(\d+))? \+\d+(?:,(\d+))? @@/u;

/**
 * The lines a unified diff adds and removes, counted within its hunks as their headers count them,
 * so that a removed line reading `-- note` counts and a file's `---` header does not.
 */
export function diffCounts(diff: string): { readonly added: number; readonly removed: number } {
	let added = 0;
	let removed = 0;
	let removing = 0;
	let adding = 0;
	for (const line of diff.split('\n')) {
		const header = HUNK_HEADER.exec(line);
		if (header !== null) {
			removing = header[1] === undefined ? 1 : Number(header[1]);
			adding = header[2] === undefined ? 1 : Number(header[2]);
		} else if ((removing > 0 || adding > 0) && !line.startsWith('\\')) {
			if (line.startsWith('-')) {
				removed += 1;
				removing -= 1;
			} else if (line.startsWith('+')) {
				added += 1;
				adding -= 1;
			} else {
				removing -= 1;
				adding -= 1;
			}
		}
	}
	return { added, removed };
}

/** The text inside the last of a tag's elements in a text; null where it has none. */
function lastElementText(text: string, tag: string): string | null {
	const close = text.lastIndexOf(`</${tag}>`);
	if (close < 0) return null;
	const open = text.lastIndexOf(`<${tag}>`, close);
	if (open < 0) return null;
	return text.slice(open + tag.length + 2, close).trim();
}

/** Blocks Antigravity adds to a person's message for the model. */
const ANTIGRAVITY_METADATA = /<(ADDITIONAL_METADATA|USER_SETTINGS_CHANGE)>[\s\S]*?<\/\1>/gu;

/**
 * What a person or the system said in an Antigravity message: the request a person's message wraps,
 * or the system's message after the lines that introduce it.
 */
export function antigravityMessageText(content: string): string {
	return (
		lastElementText(content, 'USER_REQUEST') ??
		lastElementText(content, 'SYSTEM_MESSAGE') ??
		content.replace(ANTIGRAVITY_METADATA, '').trim()
	);
}

/** Antigravity's tool output without the lines that say when the step started and ended. */
export function antigravityOutputText(content: string): string {
	return content.replace(/^(?:(?:Created|Completed) At: [^\n]*\n)+/u, '');
}

/** What a value at a token's path shows as in its mode. */
function contentText(value: unknown, mode: ContentMode): string {
	switch (mode) {
		case 'agy-message':
			return antigravityMessageText(plainText(value));
		case 'agy-output':
			return antigravityOutputText(plainText(value));
		case 'created':
			return createdText(plainText(value));
		case 'image': {
			const image = imageBlock.safeParse(value);
			return image.success
				? `data:${image.data.source.media_type};base64,${image.data.source.data}`
				: '';
		}
		case 'json':
			return value === undefined ? '' : JSON.stringify(value, null, 2);
		case 'line':
			return plainText(value).slice(0, RECORD_LIMIT);
		case 'patch':
			return patchText(value);
		case 'record':
			return JSON.stringify(value, null, 2).slice(0, RECORD_LIMIT);
		case 'replace':
			return replacementText(value);
		case 'text':
			return plainText(value);
	}
}

/** What reading content found: its text, or nothing where the token or its line no longer reads. */

/** Reads the content a token names from the transcript it came from. */
export async function readContent(blob: Blob, token: string): Promise<ConversationContent> {
	const location = decodeContentToken(token);
	if (location === null || location.end > blob.size || location.start > location.end) {
		return { kind: 'unreadable' };
	}
	const text = await readJsonlLine(blob, location.start, location.end);
	if (location.mode === 'line') return { kind: 'read', text: contentText(text, 'line') };
	let line: unknown;
	try {
		line = JSON.parse(text);
	} catch {
		return { kind: 'unreadable' };
	}
	return { kind: 'read', text: contentText(valueAt(line, location.path), location.mode) };
}
