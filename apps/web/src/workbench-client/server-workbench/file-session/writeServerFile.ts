import type { FileResult, FileWriteRequest, FileWritten } from '../../../file-session';
import { FILES_OPERATIONS } from './files-contract';
import type { ServerFileChannel } from './ServerFileChannel';
import { onServerLane, putServerData } from './server-file-upload';
import { fileFailure } from './server-file-exchange';

/**
 * How long a save's Result may take once sent: it answers after the last Put, so it covers the
 * upload of a file as large as a remote file the editor opens, over a slow link.
 */
const WRITE_DEADLINE_MILLISECONDS = 10 * 60 * 1000;
const REQUEST_ID = /^[0-9a-f]{32}$/;
const utf8 = new TextEncoder();

/**
 * Saves one file of the Workspace through `fs.write` on a lane of its own: the opening request,
 * then the text as Puts.
 */
export function writeServerFile(
	channel: ServerFileChannel,
	workspaceId: string,
	request: FileWriteRequest,
	signal: AbortSignal,
): Promise<FileResult<FileWritten>> {
	if (!REQUEST_ID.test(request.requestId)) return Promise.resolve(fileFailure('invalid-request'));
	const data = utf8.encode(request.text);
	const { precondition } = request;
	const operation = FILES_OPERATIONS['fs.write'];
	return onServerLane<FileWritten>(channel, signal, async (laneId) => {
		const transfer = channel.nextTransfer();
		const record = operation.encode({
			bom: request.bom,
			encoding: request.encoding,
			history: request.recorded === false ? undefined : 'save',
			op: 'fs.write',
			path: request.path,
			precondition:
				typeof precondition === 'string'
					? precondition
					: {
							mtimeMs: precondition.mtimeMs,
							sha256: precondition.sha256,
							size: precondition.size,
						},
			requestId: request.requestId,
			size: data.byteLength,
			transfer: transfer.toString(),
			unlock: request.unlock,
			workspaceId,
		});
		if (record === null) return fileFailure('invalid-request');
		const opening = channel.request(record, (answer) => operation.decode(answer), {
			laneId,
			signal,
			timeoutMilliseconds: WRITE_DEADLINE_MILLISECONDS,
		});
		const result = await putServerData(channel, laneId, transfer, data, opening, signal);
		if (result.kind === 'error') return result;
		const { mtimeMs, replaced, sha256, size } = result.value;
		return { kind: 'ok', value: { replaced, version: { mtimeMs, sha256, size } } };
	});
}
