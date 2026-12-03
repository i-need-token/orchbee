import {
	WORKBENCH_PROTOCOL_VERSION,
	WorkbenchMachineIdSchema,
} from '@orchbee/workbench-client-protocol';

import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';

/**
 * How the Session's release of a machine ended, which the machine's removal carries: `ended` once
 * none of its terminals runs there any more, `running` while some keep running there, `unserved`
 * where its Server runs no remote nodes, and `failed` where it refused or did not answer, which
 * keeps the machine.
 */
export type ServerMachineRelease = 'ended' | 'failed' | 'running' | 'unserved';

/** The Server spends up to fifteen seconds ending the terminals; the rest admits and carries. */
const REPLY_MILLISECONDS = 25_000;

/**
 * Asks the Session to release `machine` before its removal: the Server ends the Session's terminals
 * there while the machine's node serves them, and reaches the machine no more. It is sent once,
 * and an answer that never arrives is never repeated.
 */
export async function releaseServerMachine(
	session: Pick<ServerWorkbenchSession, 'ask'>,
	machine: string,
): Promise<ServerMachineRelease> {
	const id = WorkbenchMachineIdSchema.safeParse(machine);
	if (!id.success) return 'failed';
	const answer = await session.ask(
		{
			kind: 'workbench.machine-release',
			machine: id.data,
			protocolVersion: WORKBENCH_PROTOCOL_VERSION,
			requestId: createWorkbenchRequestId(),
		},
		REPLY_MILLISECONDS,
	);
	if (answer.kind !== 'answered' || answer.response.kind !== 'workbench.machine-release.result') {
		return 'failed';
	}
	switch (answer.response.outcome.kind) {
		case 'released':
			return answer.response.outcome.ended ? 'ended' : 'running';
		case 'unavailable':
			return 'unserved';
		case 'denied':
			return 'failed';
	}
}
