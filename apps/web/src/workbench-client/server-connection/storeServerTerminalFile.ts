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
 * Where a file goes: the machine of a terminal, or, for the first message of an Agent that has none
 * yet, the machine its start begins on, given by the Presentation that holds the start's draft.
 */
export type ServerFilePlace =
	| { readonly kind: 'draft'; readonly presentationId: string }
	| { readonly kind: 'terminal'; readonly binding: ServerTerminalBinding };

/**
 * Stores one file on the machine of a terminal this window need not show, through a viewer on a lane
 * of its own that ends with it, or on that of a draft, which takes files without one.
 */
export async function storeServerTerminalFile(
	connection: TransferConnection,
	place: ServerFilePlace,
	file: File,
	going: () => boolean,
	progress: (share: number) => void,
): Promise<StoredTerminalFile> {
	if (file.size > MAXIMUM_FILE_TRANSFER_BYTES) return { kind: 'failed', reason: 'too-large' };
	const laneId = connection.openLane();
	const exchange = async (record: Uint8Array): Promise<ClientServerResponse> =>
		decodeClientServerResponse(await connection.exchange(record, { laneId }));
	const send = (attachmentId: string): Promise<StoredTerminalFile> =>
		sendTerminalFile({ attachmentId, exchange, file, going, progress });
	try {
		if (place.kind === 'draft') return await send(place.presentationId);
		const attached = await exchange(
			encodeClientServerRequest({
				action: { kind: 'attach-binding', ...place.binding },
				kind: 'terminal.viewer',
				requestId: createClientServerRequestId(),
			}),
		);
		if (attached.kind !== 'terminal.viewer.result' || attached.outcome.kind !== 'attached') {
			return FILE_TRANSFER_UNAVAILABLE;
		}
		return await send(attached.outcome.attachmentId);
	} catch {
		return FILE_TRANSFER_UNAVAILABLE;
	} finally {
		connection.closeLane(laneId);
	}
}
