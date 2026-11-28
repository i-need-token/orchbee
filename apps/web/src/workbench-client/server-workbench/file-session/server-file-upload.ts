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
