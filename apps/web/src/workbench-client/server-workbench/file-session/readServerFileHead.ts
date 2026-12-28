import type { FileHead, FileHeadRequest, FileResult } from '../../../file-session';
import { fetchServerChunk } from './fetchServerChunk';
import { FILES_OPERATIONS } from './files-contract';
import type { ServerFileChannel } from './ServerFileChannel';
import { CANCELLED, fileFailure, unansweredError, untilAborted } from './server-file-exchange';

/** A file of any size has a beginning to read, as `fs.read` admits any limit. */
const NO_LIMIT = Number.MAX_SAFE_INTEGER;

/**
 * Reads the first lines of a text file through `fs.read`, over a lane of its own. The opening request
 * and the first chunk go together, and that chunk mostly is all. Each round after it asks for twice
 * as many as the last, so that a line far down takes few rounds. Closing the lane drops the transfer
 * with all of the file it has not sent.
 */
export async function readServerFileHead(
	channel: ServerFileChannel,
	workspaceId: string,
	request: FileHeadRequest,
	signal: AbortSignal,
): Promise<FileResult<FileHead>> {
	const transfer = channel.nextTransfer();
	const opening = FILES_OPERATIONS['fs.read'].encode({
		limit: NO_LIMIT,
		mode: 'text',
		op: 'fs.read',
		path: request.path,
		transfer: transfer.toString(),
		workspaceId,
	});
	if (opening === null) return fileFailure('invalid-request');
	const release = await channel.budget.enter('transfer', signal);
	if (release === null) return CANCELLED;
	// Chunks still waiting for room give up once the read ends, whichever way it ends.
	const ending = new AbortController();
	let laneId: bigint;
	try {
		laneId = channel.connection.openLane();
	} catch (error) {
		release();
		return { error: unansweredError(error), kind: 'error' };
	}
	const source = {
		channel,
		laneId,
		signal: AbortSignal.any([signal, ending.signal]),
		transfer,
		workspaceId,
	};
	const read = async (): Promise<FileResult<FileHead>> => {
		const opened = channel.request(
			opening,
			(record) => FILES_OPERATIONS['fs.read'].decode(record),
			{ laneId, signal },
		);
		let asked = [fetchServerChunk(source, 0)];
		const facts = await opened;
		if (facts.kind === 'error') return facts;
		const { binary, size } = facts.value;
		if (binary) return { kind: 'ok', value: { kind: 'binary', size } };
		const { chunkLength } = channel;
		// The text keeps a leading U+FEFF the Server decoded; the file's own mark never arrives.
		const utf8 = new TextDecoder('utf-8', { ignoreBOM: true });
		let offset = 0;
		let text = '';
		for (;;) {
			for (const pending of asked) {
				const answer = await pending;
				if (answer.kind === 'error') return answer;
				const { data, end } = answer.chunk;
				if (answer.chunk.offset !== BigInt(offset)) return fileFailure('failed');
				text += utf8.decode(data, { stream: true });
				offset += data.byteLength;
				if (end !== null) return { kind: 'ok', value: { kind: 'text', size, text, whole: true } };
				if (data.byteLength !== chunkLength) return fileFailure('failed');
			}
			if (offset >= request.bytes || lineBreaks(text) >= request.lines) {
				return { kind: 'ok', value: { kind: 'text', size, text, whole: false } };
			}
			// One chunk at the file's size too, for the empty end of output that fills its last chunk.
			const left = Math.max(1, Math.floor((size - offset) / chunkLength) + 1);
			asked = Array.from(
				{ length: Math.min(2 * asked.length, left, channel.chunkWindow) },
				// Every chunk but the last fills its length, so their offsets are known.
				(_, index) => fetchServerChunk(source, offset + index * chunkLength),
			);
		}
	};
	try {
		return await untilAborted(read(), signal);
	} finally {
		ending.abort();
		channel.connection.closeLane(laneId);
		release();
	}
}

function lineBreaks(text: string): number {
	let count = 0;
	for (let at = text.indexOf('\n'); at !== -1; at = text.indexOf('\n', at + 1)) count += 1;
	return count;
}
