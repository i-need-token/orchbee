import { z } from 'zod';

import type { ConversationContent, ConversationText } from '../agent-conversation-model';
import { readJsonlLine } from './jsonl-lines';
import { lineDiff, textLines } from './text-lines';

/**
 * How a token turns the value it names into what the view shows: the text as it is, any value as
 * indented JSON, Claude Code's patch hunks as a unified diff, a new file as a diff that adds every
 * line, an edit as a diff of what it changes, Antigravity's message without the tags around it,
 * its tool output without its time lines or what a command it ran printed without the lines that
 * frame it, what one Codex Agent told another without the lines before it, an image's own data, the
 * record itself, or the line as the file has it.
 *
 * Four modes take the last part of the path as their argument instead of a key: `pasted` the index
 * of a block the person pasted, `tag` the tags, separated by `|`, whose elements' texts it reads one
 * per line, `after-tag` the tag after whose element the text it reads starts, and `json-field` the
 * field it reads of the JSON that the text holds, such as a call's arguments.
 */
export type ContentMode =
	| 'after-tag'
	| 'agy-answer'
	| 'agy-command'
	| 'agy-message'
	| 'agy-output'
	| 'codex-message'
	| 'created'
	| 'edit'
	| 'image'
	| 'json'
	| 'json-field'
	| 'line'
	| 'pasted'
	| 'patch'
	| 'record'
	| 'tag'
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
	'after-tag',
	'agy-answer',
	'agy-command',
	'agy-message',
	'agy-output',
	'codex-message',
	'created',
	'edit',
	'image',
	'json',
	'json-field',
	'line',
	'pasted',
	'patch',
	'record',
	'tag',
	'text',
]);

/** The most of a record or line the view shows, in UTF-16 code units. */
const RECORD_LIMIT = 100_000;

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
 * The bytes of the record a token reads, and the token that reads the same content from a copy of
 * only those bytes, for a reader that fetches them from where the record is; null for a token no
 * transcript wrote.
 */
export function contentTokenBytes(
	token: string,
): { readonly end: number; readonly start: number; readonly token: string } | null {
	const location = decodeContentToken(token);
	if (location === null || location.start > location.end) return null;
	const { end, start } = location;
	return { end, start, token: encodeContentToken({ ...location, end: end - start, start: 0 }) };
}

/** A file an Agent keeps beside its record, such as an image the person gave it. */
export interface ContentPart {
	readonly mediaType: string;
	/** Its path on the record's machine, as that machine spells paths. */
	readonly path: string;
}

const PART_TOKEN = 'part:';
const partFields = z.tuple([z.string().min(1), z.string().min(1)]);

/** What a model carries to name a file an Agent keeps beside its record. */
export function encodePartToken({ mediaType, path }: ContentPart): string {
	return `${PART_TOKEN}${JSON.stringify([mediaType, path])}`;
}

/** The file beside the record a token names; null for a token that names the record's own content. */
export function contentTokenPart(token: string): ContentPart | null {
	if (!token.startsWith(PART_TOKEN)) return null;
	let parsed: unknown;
	try {
		parsed = JSON.parse(token.slice(PART_TOKEN.length));
	} catch {
		return null;
	}
	const fields = partFields.safeParse(parsed);
	return fields.success ? { mediaType: fields.data[0], path: fields.data[1] } : null;
}

/**
 * A copy of a text that holds no more than itself. An engine keeps a slice as a view onto the string
 * it was cut from, so the few hundred characters a conversation keeps of each long output would keep
 * every output whole until the read ends; a string joined to another and cut again is copied out.
 */
export function detached(text: string): string {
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

/** A new file's content as a diff that adds each of its lines. */
export function createdText(content: string): string {
	const added = textLines(content).map((line) => `+${line}`);
	if (added.length === 0) return '';
	return [`@@ -0,0 +1,${String(added.length)} @@`, ...added].join('\n');
}

/** What an edit's call puts in the place of what, one text for another. */
interface Replaced {
	readonly after: string;
	readonly before: string;
}

const antigravityReplacement = z
	.object({ Replacement: z.string(), Target: z.string() })
	.transform(({ Replacement: after, Target: before }): Replaced => ({ after, before }));
const edit = z.union([
	z
		.object({ new_string: z.string(), old_string: z.string() })
		.transform(({ new_string: after, old_string: before }): readonly Replaced[] => [
			{ after, before },
		]),
	z.object({ Edits: z.array(antigravityReplacement).min(1) }).transform(({ Edits }) => Edits),
	antigravityReplacement.transform((replaced): readonly Replaced[] => [replaced]),
	z
		.object({ Append: z.literal(true), Content: z.string() })
		.transform(({ Content: after }): readonly Replaced[] => [{ after, before: '' }]),
]);

/**
 * What an edit changes, as its call records it: one text or several of a file, each by another, or
 * what goes to the file's end. A call doesn't say at which lines of the file that is.
 */
export function editText(call: unknown): string {
	const replaced = edit.safeParse(call);
	if (!replaced.success) return '';
	return replaced.data
		.map(({ after, before }) => lineDiff(before, after))
		.filter((diff) => diff !== '')
		.join('\n');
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

/**
 * What Antigravity wraps in a tag's element of a text, from the first line that starts with its opening
 * mark to its last closing one: both what is wrapped and the lines above it may name the tag too. Null
 * where the text has none.
 */
function wrappedText(text: string, tag: string): string | null {
	const mark = `<${tag}>`;
	const open = text.startsWith(mark) ? 0 : text.indexOf(`\n${mark}`) + 1;
	const start = open + mark.length;
	const close = text.lastIndexOf(`</${tag}>`);
	return text.startsWith(mark, open) && close >= start ? text.slice(start, close).trim() : null;
}

/** Blocks Antigravity adds to a person's message for the model. */
const ANTIGRAVITY_METADATA = /<(ADDITIONAL_METADATA|USER_SETTINGS_CHANGE)>[\s\S]*?<\/\1>/gu;

/** The header Antigravity puts before a message it hands on to a conversation. */
const HANDED_ON = /^\[Message\]\s+timestamp=(\S+)\s+sender=(\S+)\s+priority=\S+\s+content=/u;
/** What the system says as a subagent stops for now, before what the subagent last said. */
const SUBAGENT_IDLE =
	/^Subagent ([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}) has gone idle\.(?:[^:\n]*:)?\s*/u;

/**
 * A message Antigravity hands on to a conversation in a system message: from another Agent, which a
 * conversation id names; from the conversation's own background task, as `<conversation>/task-3`; or
 * from `system`, which says so when a subagent stops for now and passes on what it last said.
 */
export interface AntigravityHandedOn {
	readonly sender: string;
	/** When it was sent, which may be well before the conversation took it; null where it does not say. */
	readonly sentAt: number | null;
	/** The conversation of the subagent that stopped for now, where the system says one did. */
	readonly idle: string | null;
	/** What the sender said, or what the subagent that stopped last said. */
	readonly content: string;
}

/** The message a system message hands on, if it is one. */
export function antigravityHandedOn(content: string): AntigravityHandedOn | null {
	const text = wrappedText(content, 'SYSTEM_MESSAGE');
	const head = text === null ? null : HANDED_ON.exec(text);
	if (text === null || head === null) return null;
	const sentAt = Date.parse(head[1] ?? '');
	const message = { sender: head[2] ?? '', sentAt: Number.isNaN(sentAt) ? null : sentAt };
	const said = text.slice(head[0].length).trim();
	const idle = message.sender === 'system' ? SUBAGENT_IDLE.exec(said) : null;
	return idle === null
		? { ...message, content: said, idle: null }
		: { ...message, content: said.slice(idle[0].length), idle: idle[1] ?? null };
}

/** The command Antigravity records before a request it took in Plan mode. */
const PLAN_COMMAND = /^\/plan\s+/u;

/**
 * Whether a person's Antigravity message was taken in Plan mode: agy records it as `/plan` and the
 * text, with a PLAN element after the request.
 */
export function antigravityPlanned(content: string): boolean {
	const request = wrappedText(content, 'USER_REQUEST');
	return (
		request !== null &&
		PLAN_COMMAND.test(request) &&
		/<PLAN[\s>]/u.test(content.slice(content.lastIndexOf('</USER_REQUEST>')))
	);
}

/**
 * The request a person's Antigravity message wraps, as they wrote it: without the `/plan` agy puts
 * before one it took in Plan mode, while one typed with `/plan` and not taken so stays as typed.
 */
function antigravityRequestText(content: string): string | null {
	const request = wrappedText(content, 'USER_REQUEST');
	if (request === null) return null;
	return antigravityPlanned(content) ? request.replace(PLAN_COMMAND, '') : request;
}

/** How Antigravity tells its model that a message is a command of its own, after the message itself. */
const COMMAND_EXPLAINED = /^(\/\S+) is a \[Slash Command\]/mu;

/** Whether a person's Antigravity message, whose request reads `text`, is a command of Antigravity's. */
export function antigravityCommand(content: string, text: string): boolean {
	const said = content.slice(content.lastIndexOf('</USER_REQUEST>'));
	const command = COMMAND_EXPLAINED.exec(said)?.[1];
	return command !== undefined && text.split(/\s/u, 1)[0] === command;
}

/**
 * What a person or the system said in an Antigravity message: the request a person's message wraps,
 * or the system's message after the lines that introduce it, which for a message handed on is what
 * its sender said.
 */
export function antigravityMessageText(content: string): string {
	return (
		antigravityRequestText(content) ??
		antigravityHandedOn(content)?.content ??
		wrappedText(content, 'SYSTEM_MESSAGE') ??
		content.replace(ANTIGRAVITY_METADATA, '').trim()
	);
}

/** How the model tells Antigravity that a goal is reached or given up, in the middle of its answer. */
const GOAL_MARK = /[ \t]*<!-- GOAL_(?:CANCELLED|COMPLETE) -->[ \t]*\n?/gu;

/** What the model answered in an Antigravity message, without what it tells Antigravity alone. */
export function antigravityAnswerText(content: string): string {
	return content.replace(GOAL_MARK, '').trimEnd();
}

/** Antigravity's tool output without the lines that say when the step started and ended. */
export function antigravityOutputText(content: string): string {
	return content.replace(/^(?:(?:Created|Completed) At: [^\n]*\n)+/u, '');
}

/** The line Antigravity starts a command's result with once the command ended. */
const COMMAND_EXITED = /^Command exited with code (-?\d+)\.[^\S\n]*(?:\n|$)\s*/u;
/** The line Antigravity puts before what a command printed. */
const COMMAND_OUTPUT = /^Command output:[^\S\n]*(?:\n|$)/u;
/** What Antigravity says in place of the output of a command that printed nothing. */
const NO_COMMAND_OUTPUT = /^No output from the command\.\s*$/u;

/** What a command Antigravity ran printed, and the code it exited with where its result says. */
export interface AntigravityCommandOutput {
	readonly exitCode: number | null;
	/** What the command printed, without the lines Antigravity frames it with. */
	readonly text: string;
}

/**
 * A command's result as Antigravity writes it, `Command exited with code N.`, a blank line, then
 * `Command output:` and what the command printed: the output alone, and the exit code apart.
 */
export function antigravityCommandOutput(content: string): AntigravityCommandOutput {
	let text = antigravityOutputText(content);
	const exited = COMMAND_EXITED.exec(text);
	if (exited !== null) text = text.slice(exited[0].length);
	const output = COMMAND_OUTPUT.exec(text);
	if (output !== null) text = text.slice(output[0].length);
	else if (NO_COMMAND_OUTPUT.test(text)) text = '';
	return { exitCode: exited === null ? null : Number(exited[1]), text };
}

const PASTED_OPEN = /<pasted_content(?:\s[^>]*)?>/gu;
const PASTED_CLOSE = '</pasted_content>';

/** A block a person pasted into a message, which Claude Code wraps in tags: the text inside them. */
export interface PastedBlock {
	/** Where the element starts and ends in the message, tags included. */
	readonly start: number;
	readonly end: number;
	readonly text: string;
}

/** The blocks a person pasted into a message, in order. */
export function pastedBlocks(text: string): PastedBlock[] {
	const blocks: PastedBlock[] = [];
	PASTED_OPEN.lastIndex = 0;
	for (let open = PASTED_OPEN.exec(text); open !== null; open = PASTED_OPEN.exec(text)) {
		const inside = open.index + open[0].length;
		const close = text.indexOf(PASTED_CLOSE, inside);
		const end = close < 0 ? text.length : close + PASTED_CLOSE.length;
		blocks.push({
			end,
			start: open.index,
			text: text.slice(inside, close < 0 ? text.length : close).replace(/^\r?\n|\r?\n$/gu, ''),
		});
		PASTED_OPEN.lastIndex = end;
	}
	return blocks;
}

/** The text after the end of a tag's first element, as a message reads without what precedes it. */
function textAfterTag(text: string, tag: string): string {
	const close = `</${tag}>`;
	const end = text.indexOf(close);
	return end < 0 ? text : text.slice(end + close.length).trim();
}

/** What a mode that takes an argument reads from the text at the rest of the path. */
function argumentText(text: string, mode: ContentMode, argument: number | string): string {
	if (mode === 'pasted') {
		return typeof argument === 'number' ? (pastedBlocks(text)[argument]?.text ?? '') : '';
	}
	if (typeof argument !== 'string') return '';
	if (mode === 'json-field') {
		try {
			return plainText(valueAt(JSON.parse(text), [argument]));
		} catch {
			return '';
		}
	}
	if (mode === 'tag') {
		return argument
			.split('|')
			.map((tag) => elementText(text, tag))
			.filter((part) => part !== '')
			.join('\n');
	}
	return textAfterTag(text, argument);
}

/** The text of a tag's first element, trimmed; empty where there is none. */
function elementText(text: string, tag: string): string {
	const open = `<${tag}>`;
	const start = text.indexOf(open);
	if (start < 0) return '';
	const end = text.indexOf(`</${tag}>`, start + open.length);
	return text.slice(start + open.length, end < 0 ? text.length : end).trim();
}

/** What one Codex Agent told another, and what for, where the message says so. */
export interface CodexAgentMessage {
	readonly content: string;
	readonly type: string | null;
}

/** The lines Codex puts before what one Agent tells another. */
const CODEX_ENVELOPE = /^Message Type: (\w+)\n(?:(?:Task name|Sender): [^\n]*\n)*Payload:\n?/u;

export function codexAgentMessage(text: string): CodexAgentMessage {
	const envelope = CODEX_ENVELOPE.exec(text);
	return envelope === null
		? { content: text, type: null }
		: { content: text.slice(envelope[0].length), type: envelope[1] ?? null };
}

/** The start of an address that holds an image's own data, and never of one that would fetch something. */
const IMAGE_DATA = /^data:(image\/[\w.+-]+)((?:;[^;,]*)*),/u;

function base64Image(data: string, type: string): Blob {
	const characters = atob(data);
	const bytes = new Uint8Array(characters.length);
	for (let at = 0; at < characters.length; at += 1) bytes[at] = characters.charCodeAt(at);
	return new Blob([bytes], { type });
}

/** The image a record holds: a block of its type and data, an address of its data, or a PNG's base64. */
function heldImage(value: unknown): Blob | null {
	const block = imageBlock.safeParse(value);
	if (block.success) return base64Image(block.data.source.data, block.data.source.media_type);
	if (typeof value !== 'string') return null;
	if (!value.startsWith('data:')) return base64Image(value, 'image/png');
	const address = IMAGE_DATA.exec(value);
	if (address === null) return null;
	const [head, type = '', parameters = ''] = address;
	const data = decodeURIComponent(value.slice(head.length));
	return parameters.endsWith(';base64') ? base64Image(data, type) : new Blob([data], { type });
}

function recordImage(value: unknown): ConversationContent {
	try {
		const picture = heldImage(value);
		if (picture !== null) return { kind: 'picture', picture };
	} catch {
		// Data that was cut short is no base64.
	}
	return { kind: 'unreadable' };
}

/** What a value at a token's path shows as in its mode. */
function contentText(value: unknown, mode: Exclude<ContentMode, 'image'>): string {
	switch (mode) {
		case 'after-tag':
		case 'json-field':
		case 'pasted':
		case 'tag':
			// Read with their argument by `readContent`.
			return plainText(value);
		case 'agy-command':
			return antigravityCommandOutput(plainText(value)).text;
		case 'agy-answer':
			return antigravityAnswerText(plainText(value));
		case 'agy-message':
			return antigravityMessageText(plainText(value));
		case 'agy-output':
			return antigravityOutputText(plainText(value));
		case 'codex-message':
			return codexAgentMessage(plainText(value)).content;
		case 'created':
			return createdText(plainText(value));
		case 'edit':
			return editText(value);
		case 'json':
			return value === undefined ? '' : JSON.stringify(value, null, 2);
		case 'line':
			return plainText(value).slice(0, RECORD_LIMIT);
		case 'patch':
			return patchText(value);
		case 'record':
			return JSON.stringify(value, null, 2).slice(0, RECORD_LIMIT);
		case 'text':
			return plainText(value);
	}
}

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
	const { mode, path } = location;
	if (mode === 'image') return recordImage(valueAt(line, path));
	if (mode === 'after-tag' || mode === 'json-field' || mode === 'pasted' || mode === 'tag') {
		const argument = path.at(-1);
		if (argument === undefined) return { kind: 'unreadable' };
		const whole = plainText(valueAt(line, path.slice(0, -1)));
		return { kind: 'read', text: argumentText(whole, mode, argument) };
	}
	return { kind: 'read', text: contentText(valueAt(line, path), mode) };
}
