import {
	type ClientServerResponse,
	MAXIMUM_FILE_TRANSFER_BYTES,
	createClientServerRequestId,
	decodeClientServerResponse,
	encodeClientServerRequest,
} from './client-server-carrier';
import type { ServerConnection } from './server-connection';
import {
	FILE_TRANSFER_UNAVAILABLE,
	type StoredTerminalFile,
	sendTerminalFile,
} from './server-terminal-files';
import type { ServerTerminalBinding } from './server-terminal-projection';

/** The part of a connection a transfer on a lane of its own needs. */
type TransferConnection = Pick<ServerConnection, 'closeLane' | 'exchange' | 'openLane'>;

/**
 * Stores one file on the machine of a terminal this window need not show, through a viewer on a lane
 * of its own that ends with it.
 */
export async function storeServerTerminalFile(
	connection: TransferConnection,
	binding: ServerTerminalBinding,
	file: File,
	going: () => boolean,
	progress: (share: number) => void,
): Promise<StoredTerminalFile> {
	if (file.size > MAXIMUM_FILE_TRANSFER_BYTES) return { kind: 'failed', reason: 'too-large' };
	const laneId = connection.openLane();
	const exchange = async (record: Uint8Array): Promise<ClientServerResponse> =>
		decodeClientServerResponse(await connection.exchange(record, { laneId }));
	try {
		const attached = await exchange(
			encodeClientServerRequest({
				action: { kind: 'attach-binding', ...binding },
				kind: 'terminal.viewer',
				requestId: createClientServerRequestId(),
			}),
		);
		if (attached.kind !== 'terminal.viewer.result' || attached.outcome.kind !== 'attached') {
			return FILE_TRANSFER_UNAVAILABLE;
		}
		const { attachmentId } = attached.outcome;
		return await sendTerminalFile({ attachmentId, exchange, file, going, progress });
	} catch {
		return FILE_TRANSFER_UNAVAILABLE;
	} finally {
		connection.closeLane(laneId);
	}
}
