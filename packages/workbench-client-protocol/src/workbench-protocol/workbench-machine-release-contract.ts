import { z } from 'zod';
import {
	WORKBENCH_PROTOCOL_VERSION,
	WorkbenchMachineIdSchema,
	WorkbenchRequestIdSchema,
} from './workbench-semantic-contract';

/**
 * An admitted Client asks the Session to release a saved machine before it removes it, once the
 * handshake lists `machine-release`: the Server ends the Session's terminals there while the
 * machine's node serves, records each as stopped by the removal, and reaches that node no more.
 */
export const WorkbenchMachineReleaseRequestSchema = z
	.strictObject({
		kind: z.literal('workbench.machine-release'),
		protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
		requestId: WorkbenchRequestIdSchema,
		machine: WorkbenchMachineIdSchema,
	})
	.readonly();

const MachineReleaseOutcomeSchema = z.discriminatedUnion('kind', [
	/**
	 * `terminals` of the Session's terminals ran on the machine; `ended` says none runs there any
	 * more. Those of a node that did not serve keep running there.
	 */
	z
		.strictObject({
			kind: z.literal('released'),
			terminals: z.number().int().min(0).max(4_294_967_295),
			ended: z.boolean(),
		})
		.readonly(),
	z.strictObject({ kind: z.enum(['unavailable', 'denied']) }).readonly(),
]);
export const WorkbenchMachineReleaseResultSchema = z
	.strictObject({
		kind: z.literal('workbench.machine-release.result'),
		protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
		requestId: WorkbenchRequestIdSchema,
		outcome: MachineReleaseOutcomeSchema,
	})
	.readonly();
