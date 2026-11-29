import { z } from 'zod';
import {
	SessionIdSchema,
	WorkbenchMachineIdSchema,
	WorkbenchRequestIdSchema,
	WorkbenchRevisionSchema,
	WORKBENCH_PROTOCOL_VERSION,
} from './workbench-semantic-contract';

/** The most machines a runtime names: a Session's catalog holds no more. */
const MACHINES_MAX = 64;

const TerminalRuntimeMachineSchema = z
	.strictObject({
		machine: WorkbenchMachineIdSchema,
		/**
		 * `reconnecting` while the Server reaches the machine's node again, `disconnected` once a
		 * person disconnected the machine, `given-up` once the Server stopped reaching the node.
		 */
		state: z.enum(['reconnecting', 'disconnected', 'given-up']),
	})
	.readonly();

const WorkbenchTerminalRuntimeSchema = z
	.strictObject({
		/** Starts at 1 and advances on each change of the state. */
		revision: WorkbenchRevisionSchema.refine((revision) => revision !== '0'),
		/**
		 * `serving` while a Worker serves the terminals, `reconnecting` while the Server replaces a
		 * lost one, `given-up` once it stopped trying until the Session stops.
		 */
		state: z.enum(['serving', 'reconnecting', 'given-up']),
		/**
		 * Each machine whose remote node serves none of the Session's terminals there now, each
		 * once; sent only to a Client whose handshake answer lists `terminal-runtime-machines`. A
		 * change of them alone keeps the revision.
		 */
		machines: z
			.array(TerminalRuntimeMachineSchema)
			.max(MACHINES_MAX)
			.refine(
				(machines) => new Set(machines.map(({ machine }) => machine)).size === machines.length,
			)
			.readonly()
			.optional(),
	})
	.readonly();

const identity = {
	protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
	requestId: WorkbenchRequestIdSchema,
	sessionId: SessionIdSchema,
};
export const TerminalRuntimeRequestSchema = z
	.strictObject({ ...identity, kind: z.literal('workbench.terminal-runtime') })
	.readonly();
export const TerminalRuntimeResultSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.terminal-runtime.result'),
		outcome: z.discriminatedUnion('kind', [
			z
				.strictObject({ kind: z.literal('current'), runtime: WorkbenchTerminalRuntimeSchema })
				.readonly(),
			z
				.strictObject({ kind: z.literal('failed'), reason: z.enum(['denied', 'unavailable']) })
				.readonly(),
		]),
	})
	.readonly();
