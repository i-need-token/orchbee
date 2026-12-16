import type { CensusEntry } from '../agent-conversation-coverage';
import type { AgentConversation, AgentConversationSource } from '../agent-conversation-model';
import { conversationForms } from '../agent-conversation-policy';
import { AntigravityTranscript } from './AntigravityTranscript';
import { ClaudeCodeTranscript } from './ClaudeCodeTranscript';
import { CodexTranscript } from './CodexTranscript';
import { isCompressedRecord, unpackLines, unpackRecord } from './compressed-records';
import { conversationPieceBatches } from './conversation-pieces';
import {
	jsonlLineSplitter,
	readJsonlLines,
	type JsonlLine,
	type JsonlLineSplitter,
} from './jsonl-lines';
import { readContent } from './transcript-content';
import type {
	ConversationStage,
	PickedTranscriptFile,
	TranscriptOpenContext,
	TranscriptRequest,
	TranscriptResponse,
} from './transcript-protocol';
import type { TranscriptContext, TranscriptReader } from './transcript-reader';
import {
	readTranscriptIndexes,
	summarizeTranscript,
	type TranscriptIndexFile,
	type TranscriptSummary,
} from './transcript-summaries';

/** A file larger than this shows its end first, while the rest is read. */
const PROVISIONAL_FILE_BYTES = 8 * 1024 * 1024;
/** How much of the end of a large file the first view holds. */
const PROVISIONAL_TAIL_BYTES = 4 * 1024 * 1024;
const SUMMARY_READERS = 6;
const SUMMARY_BATCH = 64;
const REPORT_INTERVAL_MS = 120;
/**
 * The least time between two conversations a growing record sends, which grows to four times what
 * finishing and sending the last one took, so a long conversation never keeps the thread busy.
 */
const LIVE_INTERVAL_MS = 250;
const LIVE_COST_FACTOR = 4;

const cancelled = new Set<number>();

/** A record that grows, read as its bytes arrive. */
interface LiveRead {
	readonly reader: TranscriptReader;
	readonly splitter: JsonlLineSplitter;
	/** The header and entries last sent, as JSON, which the next conversation keeps where they match. */
	header: string;
	entries: readonly string[];
	/** When the last conversation went out, and how long finishing and sending it took. */
	sentAt: number;
	cost: number;
	timer: ReturnType<typeof setTimeout> | null;
}

const lives = new Map<number, LiveRead>();
/** Growing records whose reading was given up, whose bytes still on their way are dropped. */
const endedLives = new Set<number>();

function post(response: TranscriptResponse): void {
	globalThis.postMessage(response);
}

function createReader(
	source: AgentConversationSource,
	context: TranscriptContext,
): TranscriptReader {
	switch (source) {
		case 'antigravity':
			return new AntigravityTranscript(context);
		case 'claude-code':
			return new ClaudeCodeTranscript(context);
		case 'codex':
			return new CodexTranscript(context);
	}
}

function sendConversation(
	requestId: number,
	stage: ConversationStage,
	conversation: AgentConversation,
	census: readonly CensusEntry[] | null,
): void {
	const { entries, ...header } = conversation;
	post({ header, keep: 0, kind: 'conversation-start', requestId, stage });
	for (const pieces of conversationPieceBatches(entries)) {
		post({ kind: 'conversation-pieces', pieces, requestId });
	}
	post({ census, kind: 'conversation-end', requestId, stage });
}

async function open(
	requestId: number,
	picked: File,
	source: AgentConversationSource,
	context: TranscriptOpenContext,
	forms: boolean,
): Promise<void> {
	const isCancelled = (): boolean => cancelled.has(requestId);
	// A compressed record is unpacked into a file of its own first, which later reads of its content
	// take in its place.
	const file = (await isCompressedRecord(picked))
		? await unpackRecord(picked, isCancelled)
		: picked;
	if (file === null || isCancelled()) return;
	if (file !== picked) post({ file, kind: 'unpacked', requestId });
	if (file.size > PROVISIONAL_FILE_BYTES) {
		const reader = createReader(source, { ...context, partial: true });
		await readJsonlLines(file, (line) => reader.read(line), {
			cancelled: isCancelled,
			from: file.size - PROVISIONAL_TAIL_BYTES,
		});
		if (isCancelled()) return;
		sendConversation(requestId, 'provisional', reader.finish(), null);
	}
	const reader = createReader(source, { ...context, partial: false });
	let reported = 0;
	await readJsonlLines(file, (line) => reader.read(line), {
		cancelled: isCancelled,
		onProgress: (read) => {
			const now = performance.now();
			if (now - reported < REPORT_INTERVAL_MS) return;
			reported = now;
			post({ kind: 'progress', read, requestId, total: file.size });
		},
	});
	if (isCancelled()) return;
	const conversation = reader.finish();
	sendConversation(requestId, 'final', conversation, reader.census());
	// Counted after the conversation is sent, so the page shows it no later for the count.
	if (forms && !isCancelled()) {
		post({ forms: conversationForms(conversation), kind: 'forms', requestId });
	}
}

/**
 * The end of a growing record, which shows first while the rest is read. Its last line may still be
 * on its way, so only lines that end are read.
 */
function readLiveTail(
	requestId: number,
	source: AgentConversationSource,
	context: TranscriptOpenContext,
	offset: number,
	bytes: Uint8Array,
): void {
	if (endedLives.has(requestId)) return;
	const reader = createReader(source, { ...context, partial: true });
	const splitter = jsonlLineSplitter((line) => reader.read(line), offset, Infinity, offset > 0);
	splitter.push(bytes);
	sendConversation(requestId, 'provisional', reader.finish(), null);
}

/**
 * The next bytes of a growing record. The line they end with may still be on its way, so it waits
 * for the bytes that end it; once they reach the record's end, a conversation goes out.
 */
function readLiveBytes(
	requestId: number,
	source: AgentConversationSource,
	context: TranscriptOpenContext,
	offset: number,
	bytes: Uint8Array,
	caughtUp: boolean,
): void {
	if (endedLives.has(requestId)) return;
	let live = lives.get(requestId);
	if (live === undefined) {
		const reader = createReader(source, { ...context, partial: false });
		live = {
			cost: 0,
			entries: [],
			header: '',
			reader,
			sentAt: 0,
			splitter: jsonlLineSplitter((line) => reader.read(line), 0, Infinity, false),
			timer: null,
		};
		lives.set(requestId, live);
	}
	if (live.splitter.position() !== offset) throw new Error('A growing record skipped bytes');
	live.splitter.push(bytes);
	post({ kind: 'live-read', offset: offset + bytes.length, requestId });
	if (!caughtUp || live.timer !== null) return;
	const due = live.sentAt + Math.max(LIVE_INTERVAL_MS, LIVE_COST_FACTOR * live.cost);
	const reading = live;
	live.timer = setTimeout(
		() => {
			reading.timer = null;
			if (lives.get(requestId) === reading) sendLive(requestId, reading);
		},
		live.sentAt === 0 ? 0 : Math.max(0, due - performance.now()),
	);
}

/** Sends the conversation of a growing record, with only the entries that changed since the last. */
function sendLive(requestId: number, live: LiveRead): void {
	const started = performance.now();
	const { entries, ...header } = live.reader.finish();
	const shown = entries.map((entry) => JSON.stringify(entry));
	const headerText = JSON.stringify(header);
	let keep = 0;
	while (keep < shown.length && shown[keep] === live.entries[keep]) keep += 1;
	const changed = keep < shown.length || shown.length !== live.entries.length;
	if (changed || headerText !== live.header) {
		post({ header, keep, kind: 'conversation-start', requestId, stage: 'final' });
		for (const pieces of conversationPieceBatches(entries.slice(keep))) {
			post({ kind: 'conversation-pieces', pieces, requestId });
		}
		post({ census: null, kind: 'conversation-end', requestId, stage: 'final' });
	}
	live.entries = shown;
	live.header = headerText;
	live.sentAt = performance.now();
	live.cost = live.sentAt - started;
}

function endLive(requestId: number): void {
	endedLives.add(requestId);
	const live = lives.get(requestId);
	if (live?.timer !== null && live?.timer !== undefined) clearTimeout(live.timer);
	lives.delete(requestId);
}

/** Reads a whole record only to count what it holds and the forms the view shows of it. */
async function countRecord(
	requestId: number,
	file: File,
	source: AgentConversationSource,
): Promise<void> {
	const isCancelled = (): boolean => cancelled.has(requestId);
	const reader = createReader(source, { id: null, partial: false, title: null, workspace: null });
	const read = (line: JsonlLine): void => {
		reader.read(line);
	};
	// A scan reads many records at once, so a compressed one is read as it unpacks.
	if (await isCompressedRecord(file)) await unpackLines(file, read, isCancelled);
	else await readJsonlLines(file, read, { cancelled: isCancelled });
	if (isCancelled()) return;
	const conversation = reader.finish();
	post({
		census: reader.census(),
		forms: conversationForms(conversation),
		kind: 'census',
		requestId,
	});
}

async function summarize(requestId: number, files: readonly PickedTranscriptFile[]): Promise<void> {
	const indexFiles: TranscriptIndexFile[] = [];
	const transcripts: PickedTranscriptFile[] = [];
	for (const picked of files) {
		if (picked.role.kind === 'transcript') transcripts.push(picked);
		else indexFiles.push({ file: picked.file, role: picked.role });
	}
	const indexes = await readTranscriptIndexes(indexFiles);
	const total = transcripts.length;
	const queue = [...transcripts];
	let done = 0;
	let batch: TranscriptSummary[] = [];
	let reported = performance.now();
	const flush = (): void => {
		post({ done, kind: 'summaries', requestId, summaries: batch, total });
		batch = [];
		reported = performance.now();
	};
	const work = async (): Promise<void> => {
		for (let next = queue.shift(); next !== undefined; next = queue.shift()) {
			if (cancelled.has(requestId)) return;
			const { file, fileId, role } = next;
			if (role.kind !== 'transcript') continue;
			let summary: TranscriptSummary | null = null;
			try {
				summary = await summarizeTranscript(fileId, file, role, indexes);
			} catch {
				// A file that no longer reads, as one deleted since it was picked, is left out.
				summary = null;
			}
			done += 1;
			if (summary !== null) batch.push(summary);
			if (batch.length >= SUMMARY_BATCH || performance.now() - reported > REPORT_INTERVAL_MS)
				flush();
		}
	};
	await Promise.all(Array.from({ length: SUMMARY_READERS }, work));
	if (!cancelled.has(requestId)) flush();
}

async function handle(request: TranscriptRequest): Promise<void> {
	switch (request.kind) {
		case 'cancel':
			cancelled.add(request.requestId);
			endLive(request.requestId);
			return;
		case 'census':
			await countRecord(request.requestId, request.file, request.source);
			return;
		case 'open':
			await open(request.requestId, request.file, request.source, request.context, request.forms);
			return;
		case 'live-bytes':
			readLiveBytes(
				request.requestId,
				request.source,
				request.context,
				request.offset,
				request.bytes,
				request.caughtUp,
			);
			return;
		case 'live-tail':
			readLiveTail(
				request.requestId,
				request.source,
				request.context,
				request.offset,
				request.bytes,
			);
			return;
		case 'read-content':
			post({
				kind: 'content',
				requestId: request.requestId,
				result: await readContent(request.file, request.token),
			});
			return;
		case 'summarize':
			await summarize(request.requestId, request.files);
			return;
	}
}

// The page that starts this worker is the only sender, so its messages carry the protocol's shape.
globalThis.addEventListener('message', (event: MessageEvent<TranscriptRequest>) => {
	const request = event.data;
	handle(request)
		.catch((error: unknown) => {
			if (request.kind === 'live-bytes' || request.kind === 'live-tail') endLive(request.requestId);
			post({
				kind: 'failed',
				message: error instanceof Error ? error.message : String(error),
				requestId: request.requestId,
			});
		})
		.finally(() => {
			if (request.kind !== 'cancel') cancelled.delete(request.requestId);
		});
});
