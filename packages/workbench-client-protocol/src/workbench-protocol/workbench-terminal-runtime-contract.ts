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
 * spelling with 64 machines, each `held-by-session` with a holder whose version and Session name are
 * at their longest encoding, and 1024 stops, as the Rust binding declares it.
 */
export const WORKBENCH_MAXIMUM_ENCODED_TERMINAL_RUNTIME_RESULT_BYTES = 142_487;

/**
 * Another local Session that keeps this computer's machine connections in a hub of its own older
 * version: the version it runs, or the hub's own where the hub cannot name it, and its name where the
 * hub can.
 */
const TerminalRuntimeHolderSchema = z
	.strictObject({
		version: z.string().regex(/^[!-~]{1,64}$/u),
		session: z
			.string()
			.regex(/^[A-Za-z0-9._-]{1,64}$/u)
			.optional(),
	})
	.readonly();

const TerminalRuntimeMachineSchema = z
	.strictObject({
		machine: WorkbenchMachineIdSchema,
		/**
		 * `reconnecting` while the Server reaches the machine's node again, `disconnected` once a
		 * person disconnected the machine, `given-up` once the Server stopped reaching the node.
		 * To a Client whose handshake answer lists `terminal-runtime-machine-updates`, also
		 * `updating` while Orchbee is installed there, `needs-update` while the machine's Orchbee is
		 * older and nothing installs it by itself, `local-needs-update` while it is newer than this
		 * computer's, and `held-by-session` while another local Session of an older version keeps
		 * this computer's machine connections until it updates or ends. To one that also lists
		 * `terminal-runtime-hub-elevated`, also `hub-elevated` while an Orchbee running as
		 * administrator on this computer keeps the machine hub, which refuses the Server until that
		 * Orchbee ends.
		 */
		state: z.enum([
			'reconnecting',
			'disconnected',
			'given-up',
			'updating',
			'needs-update',
			'local-needs-update',
			'held-by-session',
			'hub-elevated',
		]),
		/** The Session that keeps the machine connections, exactly while `held-by-session`. */
		holder: TerminalRuntimeHolderSchema.optional(),
	})
	.refine((machine) => (machine.state === 'held-by-session') === (machine.holder !== undefined))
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
		 * lost one, `given-up` once its attempts failed, until a later one succeeds.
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
