import type { AgentConversation, AgentConversationSource } from '../agent-conversation-model';
import { AntigravityTranscript } from './AntigravityTranscript';
import { ClaudeCodeTranscript } from './ClaudeCodeTranscript';
import { CodexTranscript } from './CodexTranscript';
import { conversationPieceBatches } from './conversation-pieces';
import { readJsonlLines } from './jsonl-lines';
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

const cancelled = new Set<number>();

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
): void {
	const { entries, ...header } = conversation;
	post({ header, kind: 'conversation-start', requestId, stage });
	for (const pieces of conversationPieceBatches(entries)) {
		post({ kind: 'conversation-pieces', pieces, requestId });
	}
	post({ kind: 'conversation-end', requestId, stage });
}

async function open(
	requestId: number,
	file: File,
	source: AgentConversationSource,
	context: TranscriptOpenContext,
): Promise<void> {
	const isCancelled = (): boolean => cancelled.has(requestId);
	if (file.size > PROVISIONAL_FILE_BYTES) {
		const reader = createReader(source, { ...context, partial: true });
		await readJsonlLines(file, (line) => reader.read(line), {
			cancelled: isCancelled,
			from: file.size - PROVISIONAL_TAIL_BYTES,
		});
		if (isCancelled()) return;
		sendConversation(requestId, 'provisional', reader.finish());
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
	sendConversation(requestId, 'final', reader.finish());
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
			return;
		case 'open':
			await open(request.requestId, request.file, request.source, request.context);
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
