import type { FileResult } from '../../../file-session';
import { FILES_PUT } from './files-contract';
import type { ServerFileChannel } from './ServerFileChannel';
import { CANCELLED, fileFailure, unansweredError, untilAborted } from './server-file-exchange';

/**
 * Runs `work` on a lane of its own, which a caller who gives up closes, so the Server stops what
 * runs on it.
 */
export async function onServerLane<Value>(
	channel: ServerFileChannel,
	signal: AbortSignal,
	work: (laneId: bigint) => Promise<FileResult<Value>>,
): Promise<FileResult<Value>> {
	const release = await channel.budget.enter('transfer', signal);
	if (release === null) return CANCELLED;
	const { connection } = channel;
	let laneId: bigint;
	try {
		laneId = connection.openLane();
	} catch (error) {
		release();
		return { error: unansweredError(error), kind: 'error' };
	}
	const cancel = (): void => connection.closeLane(laneId);
	signal.addEventListener('abort', cancel, { once: true });
	try {
		return await untilAborted(work(laneId), signal);
	} finally {
		signal.removeEventListener('abort', cancel);
		connection.closeLane(laneId);
		release();
	}
}

/**
 * Sends `data` on `laneId` as the Puts of `transfer`, which `opening` opened, the last one
 * committing it, and settles with the opening request's answer, or with the first Put that failed.
 */
export async function putServerData<Value>(
	channel: ServerFileChannel,
	laneId: bigint,
	transfer: bigint,
	data: Uint8Array,
	opening: Promise<FileResult<Value>>,
	signal: AbortSignal,
): Promise<FileResult<Value>> {
	const puts: Promise<FileResult<null>>[] = [];
	const length = channel.chunkLength;
	let offset = 0;
	do {
		const piece = data.subarray(offset, offset + length);
		const final = offset + piece.byteLength === data.byteLength;
		puts.push(put(channel, laneId, transfer, offset, final, piece, signal));
		offset += piece.byteLength;
	} while (offset < data.byteLength);
	const [answer, ...pieces] = await Promise.all([opening, ...puts]);
	if (answer.kind === 'error') return answer;
	const failed = pieces.find((piece) => piece.kind === 'error');
	return failed?.kind === 'error' ? failed : answer;
}

/**
 * Sends a blob on `laneId` as `putServerData` sends bytes, reading it as the connection takes it;
 * null once its content cannot be read, which leaves the transfer for its lane's close to end.
 */
export async function putServerBlob<Value>(
	channel: ServerFileChannel,
	laneId: bigint,
	transfer: bigint,
	content: Blob,
	opening: Promise<FileResult<Value>>,
	signal: AbortSignal,
): Promise<FileResult<Value> | null> {
	const { size } = content;
	const sending = new Set<Promise<void>>();
	let refused: FileResult<null> | null = null;
	let answered = false;
	void opening.then(() => {
		answered = true;
	});
	let offset = 0;
	do {
		const end = Math.min(offset + channel.chunkLength, size);
		const piece = await readBlob(content, offset, end);
		if (piece === null) return null;
		// An answer before the last piece is a failure, as a refused piece is.
		if (answered || signal.aborted) break;
		const sent: Promise<void> = put(
			channel,
			laneId,
			transfer,
			offset,
			end === size,
			piece,
			signal,
		).then((answer) => {
			sending.delete(sent);
			if (answer.kind === 'error') refused ??= answer;
		});
		sending.add(sent);
		offset = end;
		if (sending.size >= channel.chunkWindow) await Promise.race(sending);
	} while (offset < size && refused === null);
	const [answer] = await Promise.all([opening, ...sending]);
	return answer.kind === 'ok' && refused !== null ? refused : answer;
}

/** A piece of a blob; null when its content cannot be read, as a file's that changed cannot. */
async function readBlob(content: Blob, start: number, end: number): Promise<Uint8Array | null> {
	try {
		const piece = new Uint8Array(await content.slice(start, end).arrayBuffer());
		return piece.byteLength === end - start ? piece : null;
	} catch {
		return null;
	}
}

async function put(
	channel: ServerFileChannel,
	laneId: bigint,
	transfer: bigint,
	offset: number,
	final: boolean,
	data: Uint8Array,
	signal: AbortSignal,
): Promise<FileResult<null>> {
	const record = FILES_PUT.encode(transfer, BigInt(offset), final, data);
	if (record === null) return fileFailure('invalid-request');
	const release = await channel.budget.enter('chunk', signal);
	if (release === null) return CANCELLED;
	try {
		const reply = FILES_PUT.decode(await channel.connection.exchange(record, { laneId }));
		if (reply === null) return fileFailure('failed');
		return reply;
	} catch (error) {
		return { error: unansweredError(error), kind: 'error' };
	} finally {
		release();
	}
}
