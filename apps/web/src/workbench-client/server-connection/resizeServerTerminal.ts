import type { TerminalGeometry } from '@orchbee/terminal-protocol';

import {
	type ClientServerRequest,
	type ClientServerResponse,
	createClientServerRequestId,
	decodeClientServerResponse,
	encodeClientServerRequest,
} from './client-server-carrier';
import type { ServerConnection } from './server-connection';
import type { ServerTerminalBinding } from './server-terminal-projection';

/** The part of a connection a resize needs. */
type ResizeConnection = Pick<ServerConnection, 'closeLane' | 'exchange' | 'openLane'>;

/**
 * Resizes a terminal no Client controls, holding its control on a lane of its own only for that; the
 * terminal keeps the size until a Client's surface sizes it again. False where another Client
 * controls the terminal, whose surface sizes it, or where it cannot be resized now.
 */
export async function resizeServerTerminal(
	connection: ResizeConnection,
	binding: ServerTerminalBinding,
	geometry: TerminalGeometry,
): Promise<boolean> {
	const laneId = connection.openLane();
	const exchange = async (request: ClientServerRequest): Promise<ClientServerResponse> =>
		decodeClientServerResponse(
			await connection.exchange(encodeClientServerRequest(request), { laneId }),
		);
	try {
		const attached = await exchange({
			action: { kind: 'attach-binding', ...binding },
			kind: 'terminal.viewer',
			requestId: createClientServerRequestId(),
		});
		if (attached.kind !== 'terminal.viewer.result' || attached.outcome.kind !== 'attached') {
			return false;
		}
		const { attachmentId } = attached.outcome;
		const acquired = await exchange({
			action: { attachmentId, kind: 'acquire' },
			kind: 'terminal.control',
			requestId: createClientServerRequestId(),
		});
		if (acquired.kind !== 'terminal.control.result' || acquired.outcome.kind !== 'acquired') {
			return false;
		}
		const { controllerId } = acquired.outcome;
		const resized = await exchange({
			action: { attachmentId, controllerId, geometry, kind: 'resize', sequence: '1' },
			kind: 'terminal.control',
			requestId: createClientServerRequestId(),
		});
		return resized.kind === 'terminal.control.result' && resized.outcome.kind === 'resized';
	} finally {
		// Closing the lane lets go of the control before the Server reads this window's next request.
		connection.closeLane(laneId);
	}
}
