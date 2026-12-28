import { z } from 'zod';

import { ownWords, type AgentConversationSource } from '../agent-conversation-model';
import { isCompressedRecord, unpackStart } from './compressed-records';
import { antigravityMessageText, plainText } from './transcript-content';
import { firstLine, recordTime, taggedText } from './transcript-reader';
import type { TranscriptFileRole } from './transcriptFileRoles';

/** What a list shows of a transcript before it is opened. */
export interface TranscriptSummary {
	readonly fileId: number;
	readonly source: AgentConversationSource;
	readonly conversationId: string | null;
	readonly title: string | null;
	readonly workspace: string | null;
	/**
	 * When its last record was written, by its records or by the Agent's own index, whichever is
	 * later; when the file last changed where neither says.
	 */
	readonly updatedAt: number;
	readonly size: number;
	/** Whether an Agent's subagent wrote it, which a step of its parent's conversation opens. */
	readonly subagent: boolean;
}

/** What the Agents' own indexes say of their conversations, by conversation id. */
export interface TranscriptIndexes {
	readonly antigravityTitles: ReadonlyMap<string, string>;
	readonly antigravityWorkspaces: ReadonlyMap<string, string>;
	readonly codexTitles: ReadonlyMap<string, string>;
	/** When Codex last wrote to each conversation, which a compressed record's start cannot say. */
	readonly codexUpdates: ReadonlyMap<string, number>;
}

/** An index file the person picked, with what it is. */
export interface TranscriptIndexFile {
	readonly file: Blob;
	readonly role: Exclude<TranscriptFileRole, { readonly kind: 'transcript' }>;
}

const HEAD_BYTES = 64 * 1024;
/** Codex writes its instructions first, so a first prompt can sit further in. */
const LONG_HEAD_BYTES = 512 * 1024;
const TAIL_BYTES = 64 * 1024;
const TITLE_LENGTH = 200;

const optionalString = z.string().optional().catch(undefined);

const codexIndexLine = z.object({
	id: z.string(),
	thread_name: z.string(),
	updated_at: optionalString,
});
const antigravityHistoryLine = z.object({ conversationId: z.string(), workspace: z.string() });

const claudeLine = z.object({
	aiTitle: optionalString,
	customTitle: optionalString,
	cwd: optionalString,
	isMeta: z.boolean().optional().catch(undefined),
	isSidechain: z.boolean().optional().catch(undefined),
	lastPrompt: optionalString,
	message: z.object({ content: z.unknown().optional() }).optional().catch(undefined),
	sessionId: optionalString,
	summary: optionalString,
	timestamp: optionalString,
	type: optionalString,
});
const codexLine = z.object({
	payload: z.unknown().optional(),
	timestamp: optionalString,
	type: z.string(),
});
const codexMeta = z.object({
	cwd: optionalString,
	id: optionalString,
	parent_thread_id: z.string().nullable().optional().catch(undefined),
	source: z.unknown().optional(),
});
const codexSubagentSource = z.object({ subagent: z.unknown() });
const codexUserItem = z.object({
	item: z.object({
		content: z.array(z.object({ text: optionalString })).catch([]),
		type: z.literal('UserMessage'),
	}),
});
const codexMessage = z.object({
	content: z.array(z.object({ text: optionalString })).catch([]),
	role: z.literal('user'),
	type: z.literal('message'),
});
const antigravityLine = z.object({
	content: optionalString,
	created_at: optionalString,
	step_index: z.number(),
	type: z.string(),
});

/** Text Codex puts in a user message for the model, which the person did not write. */
const CODEX_INJECTED =
	/^(?:<environment_context>|<user_instructions>|<permissions instructions>|# AGENTS\.md)/u;

function parseLine(line: string): unknown {
	try {
		return JSON.parse(line);
	} catch {
		return null;
	}
}

async function headLines(blob: Blob, bytes: number): Promise<unknown[]> {
	const end = Math.min(blob.size, bytes);
	const lines = (await blob.slice(0, end).text()).split('\n');
	if (end < blob.size) lines.pop();
	return lines.filter((line) => line.trim() !== '').map(parseLine);
}

async function tailLines(blob: Blob, bytes: number): Promise<unknown[]> {
	const start = Math.max(0, blob.size - bytes);
	const lines = (await blob.slice(start).text()).split('\n');
	if (start > 0) lines.shift();
	return lines.filter((line) => line.trim() !== '').map(parseLine);
}

function titleLine(text: string): string | null {
	const line = firstLine(ownWords(text)).slice(0, TITLE_LENGTH);
	return line === '' ? null : line;
}

/** Text a person wrote, from a Claude Code user record; null for anything a person did not write. */
function claudePrompt(content: unknown): string | null {
	const text = plainText(content);
	const command = taggedText(text, 'command-name');
	if (command !== null) return `${command} ${taggedText(text, 'command-args') ?? ''}`.trim();
	if (
		text.startsWith('<') ||
		text.startsWith('[Request interrupted') ||
		text.startsWith('Caveat:')
	) {
		return null;
	}
	return titleLine(text);
}

/** Decodes a protocol buffer text-format string, whose bytes may be escaped one by one. */
function protobufText(raw: string): string {
	const bytes: number[] = [];
	const encoder = new TextEncoder();
	const simple = new Map([
		['"', 0x22],
		["'", 0x27],
		['\\', 0x5c],
		['a', 0x07],
		['b', 0x08],
		['f', 0x0c],
		['n', 0x0a],
		['r', 0x0d],
		['t', 0x09],
		['v', 0x0b],
	]);
	for (let index = 0; index < raw.length; index += 1) {
		const character = raw[index] ?? '';
		if (character !== '\\') {
			const code = raw.codePointAt(index) ?? 0;
			const symbol = String.fromCodePoint(code);
			bytes.push(...encoder.encode(symbol));
			index += symbol.length - 1;
			continue;
		}
		const next = raw[index + 1] ?? '';
		const octal = /^[0-7]{1,3}/u.exec(raw.slice(index + 1, index + 4));
		const hex = /^x([0-9a-fA-F]{1,2})/u.exec(raw.slice(index + 1, index + 4));
		const escaped = simple.get(next);
		if (octal !== null) {
			bytes.push(Number.parseInt(octal[0], 8) & 0xff);
			index += octal[0].length;
		} else if (hex !== null) {
			bytes.push(Number.parseInt(hex[1] ?? '0', 16));
			index += hex[0].length;
		} else if (escaped !== undefined) {
			bytes.push(escaped);
			index += 1;
		} else {
			bytes.push(...encoder.encode(next));
			index += 1;
		}
	}
	return new TextDecoder().decode(new Uint8Array(bytes));
}

const PROTOBUF_TITLE = /^\s*title:\s*"((?:[^"\\]|\\.)*)"/mu;

/** Reads the indexes among the picked files: Codex's titles, Antigravity's titles and folders. */
export async function readTranscriptIndexes(
	files: readonly TranscriptIndexFile[],
): Promise<TranscriptIndexes> {
	const codexTitles = new Map<string, string>();
	const codexUpdates = new Map<string, number>();
	const antigravityTitles = new Map<string, string>();
	const antigravityWorkspaces = new Map<string, string>();
	for (const { file, role } of files) {
		const text = await file.text();
		if (role.kind === 'antigravity-title') {
			const title = PROTOBUF_TITLE.exec(text)?.[1];
			if (title !== undefined) antigravityTitles.set(role.conversationId, protobufText(title));
			continue;
		}
		for (const line of text.split('\n')) {
			if (line.trim() === '') continue;
			const value = parseLine(line);
			if (role.kind === 'codex-index') {
				const entry = codexIndexLine.safeParse(value);
				if (!entry.success) continue;
				if (entry.data.thread_name !== '') codexTitles.set(entry.data.id, entry.data.thread_name);
				const updated = recordTime(entry.data.updated_at);
				if (updated !== null) codexUpdates.set(entry.data.id, updated);
			} else {
				const entry = antigravityHistoryLine.safeParse(value);
				if (entry.success)
					antigravityWorkspaces.set(entry.data.conversationId, entry.data.workspace);
			}
		}
	}
	return { antigravityTitles, antigravityWorkspaces, codexTitles, codexUpdates };
}

/** Which Agent wrote a transcript, from its first lines; null for a file none of them wrote. */
function sniffSource(lines: readonly unknown[]): AgentConversationSource | null {
	for (const value of lines.slice(0, 8)) {
		if (typeof value !== 'object' || value === null) continue;
		if ('step_index' in value) return 'antigravity';
		if ('payload' in value && 'type' in value) return 'codex';
		if ('sessionId' in value || 'parentUuid' in value) return 'claude-code';
	}
	return null;
}

interface SummaryParts {
	conversationId: string | null;
	title: string | null;
	workspace: string | null;
	updatedAt: number | null;
	subagent: boolean;
}

function claudeSummary(
	head: readonly unknown[],
	tail: readonly unknown[],
	parts: SummaryParts,
): void {
	let prompt: string | null = null;
	let lastPrompt: string | null = null;
	let aiTitle: string | null = null;
	let customTitle: string | null = null;
	let summary: string | null = null;
	let firstChat = true;
	for (const [index, value] of [...head, ...tail].entries()) {
		const line = claudeLine.safeParse(value);
		if (!line.success) continue;
		const record = line.data;
		const inHead = index < head.length;
		parts.conversationId ??= record.sessionId ?? null;
		if (inHead) parts.workspace ??= record.cwd ?? null;
		else if (parts.workspace === null && record.cwd !== undefined) parts.workspace = record.cwd;
		const time = recordTime(record.timestamp);
		if (time !== null && (parts.updatedAt === null || time > parts.updatedAt))
			parts.updatedAt = time;
		if (record.type === 'user' || record.type === 'assistant') {
			if (firstChat && record.isSidechain === true) parts.subagent = true;
			firstChat = false;
		}
		if (record.type === 'user' && record.isMeta !== true && prompt === null && inHead) {
			prompt = claudePrompt(record.message?.content);
		}
		if (record.type === 'ai-title') aiTitle = record.aiTitle ?? aiTitle;
		if (record.type === 'custom-title') customTitle = record.customTitle ?? customTitle;
		if (record.type === 'summary') summary = record.summary ?? summary;
		if (record.type === 'last-prompt') lastPrompt = record.lastPrompt ?? lastPrompt;
	}
	parts.title =
		customTitle ??
		aiTitle ??
		summary ??
		prompt ??
		(lastPrompt === null ? null : titleLine(lastPrompt));
}

function codexSummary(
	head: readonly unknown[],
	tail: readonly unknown[],
	parts: SummaryParts,
	{ codexTitles, codexUpdates }: TranscriptIndexes,
): boolean {
	let prompt: string | null = null;
	for (const [index, value] of [...head, ...tail].entries()) {
		const line = codexLine.safeParse(value);
		if (!line.success) continue;
		const { payload, timestamp, type } = line.data;
		const time = recordTime(timestamp);
		if (time !== null && (parts.updatedAt === null || time > parts.updatedAt))
			parts.updatedAt = time;
		if (index >= head.length) continue;
		if (type === 'session_meta') {
			const meta = codexMeta.safeParse(payload);
			if (!meta.success) continue;
			parts.conversationId ??= meta.data.id ?? null;
			parts.workspace ??= meta.data.cwd ?? null;
			const parent = meta.data.parent_thread_id;
			if (
				(parent !== undefined && parent !== null) ||
				codexSubagentSource.safeParse(meta.data.source).success
			) {
				parts.subagent = true;
			}
			continue;
		}
		if (prompt !== null) continue;
		const item = codexUserItem.safeParse(payload);
		if (item.success) {
			prompt = titleLine(item.data.item.content.map(({ text }) => text ?? '').join('\n'));
			continue;
		}
		const message = codexMessage.safeParse(payload);
		if (message.success) {
			const text = message.data.content.map(({ text: part }) => part ?? '').join('\n');
			if (!CODEX_INJECTED.test(text)) prompt = titleLine(text);
		}
	}
	const id = parts.conversationId;
	const updated = id === null ? undefined : codexUpdates.get(id);
	if (updated !== undefined && (parts.updatedAt === null || updated > parts.updatedAt))
		parts.updatedAt = updated;
	parts.title = (id === null ? undefined : codexTitles.get(id)) ?? prompt;
	return parts.title !== null;
}

function antigravitySummary(
	head: readonly unknown[],
	tail: readonly unknown[],
	parts: SummaryParts,
	indexes: TranscriptIndexes,
): void {
	let prompt: string | null = null;
	for (const [index, value] of [...head, ...tail].entries()) {
		const line = antigravityLine.safeParse(value);
		if (!line.success) continue;
		const record = line.data;
		const time = recordTime(record.created_at);
		if (time !== null && (parts.updatedAt === null || time > parts.updatedAt))
			parts.updatedAt = time;
		if (index === 0 && record.type === 'SYSTEM_MESSAGE') parts.subagent = true;
		if (prompt === null && index < head.length && record.type === 'USER_INPUT') {
			prompt = titleLine(antigravityMessageText(record.content ?? ''));
		}
	}
	const id = parts.conversationId;
	parts.title = (id === null ? undefined : indexes.antigravityTitles.get(id)) ?? prompt;
	parts.workspace = id === null ? null : (indexes.antigravityWorkspaces.get(id) ?? null);
}

/**
 * What a list shows of a transcript, from its first and last lines only, so that a folder of large
 * transcripts lists quickly; null for a file that no Agent the reader knows wrote. A compressed
 * record is read from its start alone, since reaching its end takes unpacking all of it.
 */
export async function summarizeTranscript(
	fileId: number,
	file: File,
	role: Extract<TranscriptFileRole, { readonly kind: 'transcript' }>,
	indexes: TranscriptIndexes,
): Promise<TranscriptSummary | null> {
	const compressed = await isCompressedRecord(file);
	const start = async (bytes: number): Promise<unknown[]> =>
		headLines(compressed ? await unpackStart(file, bytes) : file, bytes);
	let head = await start(HEAD_BYTES);
	const tail = !compressed && file.size > HEAD_BYTES ? await tailLines(file, TAIL_BYTES) : [];
	const source = role.source ?? sniffSource(head);
	if (source === null) return null;
	const parts: SummaryParts = {
		conversationId: role.conversationId,
		subagent: role.subagent,
		title: null,
		updatedAt: null,
		workspace: null,
	};
	switch (source) {
		case 'claude-code':
			claudeSummary(head, tail, parts);
			break;
		case 'codex':
			if (!codexSummary(head, tail, parts, indexes) && (compressed || file.size > HEAD_BYTES)) {
				head = await start(LONG_HEAD_BYTES);
				codexSummary(head, tail, parts, indexes);
			}
			break;
		case 'antigravity':
			antigravitySummary(head, tail, parts, indexes);
			break;
	}
	return {
		conversationId: parts.conversationId,
		fileId,
		size: file.size,
		source,
		subagent: parts.subagent,
		title: parts.title,
		updatedAt: parts.updatedAt ?? file.lastModified,
		workspace: parts.workspace,
	};
}
