import type { FileError } from '../../../file-session';
import type { FilesChunk } from '../../server-connection';
import { FILES_READ_CHUNK } from './files-contract';
import type { ServerFileChannel } from './ServerFileChannel';
import { unansweredError } from './server-file-exchange';

export type ServerChunkAnswer =
	| { readonly chunk: FilesChunk; readonly kind: 'chunk' }
	| { readonly error: FileError; readonly kind: 'error' };

/** An open read, or one whose opening request is on its way. */
interface ServerChunkSource {
	readonly channel: ServerFileChannel;
	readonly laneId: bigint;
	readonly signal: AbortSignal;
	readonly transfer: bigint;
	readonly workspaceId: string;
}

/** Asks for the chunk of a read that starts at `offset`, once the connection has room for it. */
export async function fetchServerChunk(
	{ channel, laneId, signal, transfer, workspaceId }: ServerChunkSource,
	offset: number,
): Promise<ServerChunkAnswer> {
	const request = FILES_READ_CHUNK.encode({
		length: channel.chunkLength,
		offset: offset.toString(),
		op: 'fs.read-chunk',
		transfer: transfer.toString(),
		workspaceId,
	});
	if (request === null) return { error: { code: 'invalid-request' }, kind: 'error' };
	const release = await channel.budget.enter('chunk', signal);
	if (release === null) return { error: { code: 'cancelled' }, kind: 'error' };
	try {
		const answer = FILES_READ_CHUNK.decode(await channel.connection.exchange(request, { laneId }));
		if (answer === null) return { error: { code: 'failed' }, kind: 'error' };
		channel.answered(answer.kind === 'error' ? answer.error : null);
		if (answer.kind === 'chunk' && answer.chunk.transfer !== transfer) {
			return { error: { code: 'failed' }, kind: 'error' };
		}
		return answer;
	} catch (error) {
		return { error: unansweredError(error), kind: 'error' };
	} finally {
		release();
	}
}
