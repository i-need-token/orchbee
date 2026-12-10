import { z } from 'zod';
import {
	SessionIdSchema,
	TerminalPresentationIdSchema,
	WorkbenchMachineIdSchema,
	WorkbenchRequestIdSchema,
	WorkbenchRevisionSchema,
	WORKBENCH_PROTOCOL_VERSION,
} from './workbench-semantic-contract';

/** The most machines a runtime names: a Session's catalog holds no more. */
const MACHINES_MAX = 64;
/** The most stopped Presentations a runtime names: a Session holds no more terminals. */
const STOPS_MAX = 1024;
/**
 * Exact encoded bound of a `workbench.terminal-runtime.result` document: the envelope at its longest
 * spelling with 64 machines, each `local-needs-update`, and 1024 stops, as the Rust binding declares
 * it.
 */
export const WORKBENCH_MAXIMUM_ENCODED_TERMINAL_RUNTIME_RESULT_BYTES = 128_023;

const TerminalRuntimeMachineSchema = z
	.strictObject({
		machine: WorkbenchMachineIdSchema,
		/**
		 * `reconnecting` while the Server reaches the machine's node again, `disconnected` once a
		 * person disconnected the machine, `given-up` once the Server stopped reaching the node.
		 * To a Client whose handshake answer lists `terminal-runtime-machine-updates`, also
		 * `updating` while Orchbee is installed there, `needs-update` while the machine's Orchbee is
		 * older and nothing installs it by itself, and `local-needs-update` while it is newer than
		 * this computer's.
		 */
		state: z.enum([
			'reconnecting',
			'disconnected',
			'given-up',
			'updating',
			'needs-update',
			'local-needs-update',
		]),
	})
	.readonly();

const TerminalRuntimeStopSchema = z
	.strictObject({
		presentationId: TerminalPresentationIdSchema,
		/** The machine whose remote node ran the terminal. */
		machine: WorkbenchMachineIdSchema,
		/**
		 * `reclaimed` once the machine's person reclaimed that node: the program ended there, and
		 * nothing starts it again. `removed` once a person removed the machine from the Session:
		 * the node ended the program while it served, and nothing starts it again.
		 */
		reason: z.enum(['reclaimed', 'removed']),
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
		/**
		 * Each Presentation whose terminal a machine stopped for good, each once; sent only to a
		 * Client whose handshake answer lists `terminal-runtime-stops`. A change of them alone keeps
		 * the revision.
		 */
		stops: z
			.array(TerminalRuntimeStopSchema)
			.max(STOPS_MAX)
			.refine(
				(stops) => new Set(stops.map(({ presentationId }) => presentationId)).size === stops.length,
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
