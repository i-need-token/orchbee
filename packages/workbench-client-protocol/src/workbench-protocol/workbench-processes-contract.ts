import { z } from 'zod';
import {
	SessionIdSchema,
	TerminalPresentationIdSchema,
	WorkbenchMachineIdSchema,
	WorkbenchPlacementSchema,
	WorkbenchProcessesViewSchema,
	WorkbenchRequestIdSchema,
	WORKBENCH_PROTOCOL_VERSION,
} from './workbench-semantic-contract';

/** The most machines a report names: a Session's catalog holds no more, and this computer. */
const MACHINES_MAX = 65;
/** The most services a report lists, and the most terminals it names. */
const SERVICES_MAX = 1024;
/** The most holders of a port outside the services. */
const HOLDERS_MAX = 2048;
/** The most processes over all terminals. */
const PROCESSES_MAX = 4096;
const FORWARDS_MAX = 64;
const ADDRESSES_MAX = 8;
const PROCESS_PORTS_MAX = 32;
const PROGRAM_BYTES_MAX = 128;
const COMMAND_BYTES_MAX = 512;
/** A bound above the longest `workbench.processes.result`, as the Rust binding declares it. */
export const WORKBENCH_MAXIMUM_ENCODED_PROCESSES_RESULT_BYTES = 8 * 1024 * 1024;

const PortSchema = z.number().int().min(1).max(65_535);
const PidSchema = z.number().int().min(0).max(0xffff_ffff);
/** Unix milliseconds by the clock of the computer the Server runs on, whatever machine it tells of. */
const MillisecondsSchema = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);

/** One line of at most `maximum` UTF-8 bytes. */
function oneLine(maximum: number) {
	return z
		.string()
		.refine((value) => !/\p{Cc}/u.test(value), 'It holds no control characters')
		.refine(
			(value) => new TextEncoder().encode(value).byteLength <= maximum,
			'It exceeds its UTF-8 byte limit',
		);
}
const ProgramSchema = oneLine(PROGRAM_BYTES_MAX);
const CommandSchema = oneLine(COMMAND_BYTES_MAX);

/**
 * One process. Its identifier and the time it was created, in the units of its machine, together name
 * no other process, so an end never reaches a later one that was given the same identifier.
 */
const ProcessReferenceSchema = z
	.strictObject({
		pid: PidSchema.min(1),
		created: z
			.string()
			.regex(/^(?:0|[1-9][0-9]{0,19})$/u)
			.refine((value) => BigInt(value) <= 18_446_744_073_709_551_615n),
	})
	.readonly();

const AddressesSchema = z
	.array(z.union([z.ipv4(), z.ipv6()]))
	.min(1)
	.max(ADDRESSES_MAX)
	.readonly();

const MachineSchema = z
	.strictObject({
		machine: WorkbenchPlacementSchema,
		state: z.discriminatedUnion('kind', [
			/** The reading that was asked for has not come yet; what is listed is of an earlier one. */
			z.strictObject({ kind: z.literal('reading') }).readonly(),
			z.strictObject({ kind: z.literal('current') }).readonly(),
			/** The machine cannot be reached; what is listed ran there when it last was. */
			z
				.strictObject({
					kind: z.literal('unreachable'),
					reason: z.enum([
						'reconnecting',
						'disconnected',
						'given-up',
						'updating',
						'needs-update',
						'local-needs-update',
						'held-by-session',
						'hub-elevated',
					]),
				})
				.readonly(),
			/** The Orchbee on the machine is too old to say what runs there. */
			z.strictObject({ kind: z.literal('unsupported') }).readonly(),
		]),
		/** Some of what runs there is left out: a terminal an older Orchbee holds, or more than a report lists. */
		partial: z.boolean().optional(),
	})
	.readonly();
const MachinesSchema = z.array(MachineSchema).max(MACHINES_MAX).readonly();

const ServiceSchema = z
	.strictObject({
		machine: WorkbenchPlacementSchema,
		/** The terminal it runs in. */
		presentationId: TerminalPresentationIdSchema,
		starter: z.enum(['terminal', 'agent']),
		port: PortSchema,
		addresses: AddressesSchema,
		/** The process a stop names. */
		process: ProcessReferenceSchema,
		program: ProgramSchema.min(1),
		command: CommandSchema,
		startedAt: MillisecondsSchema,
		/** It is its terminal's first program, so stopping it ends the terminal. */
		endsTerminal: z.boolean().optional(),
	})
	.readonly();

const PortHolderSchema = z
	.strictObject({
		machine: WorkbenchPlacementSchema,
		kind: z.enum(['outside', 'agent', 'browser', 'debugger', 'orchbee', 'private']),
		port: PortSchema,
		addresses: AddressesSchema,
		/** Null where the machine does not say whose it is. */
		pid: PidSchema.nullable(),
		/** Null where the machine does not name it, and its command with it. */
		program: ProgramSchema.nullable(),
		/** For a program outside the terminals its script comes with the folder. */
		command: CommandSchema.nullable(),
		/** The Session's terminal it runs in, for one that does. */
		presentationId: TerminalPresentationIdSchema.optional(),
	})
	.refine((holder) => holder.kind !== 'outside' || holder.presentationId === undefined)
	.refine((holder) => (holder.program === null) === (holder.command === null))
	.readonly();

const PortForwardSchema = z
	.strictObject({
		machine: WorkbenchMachineIdSchema,
		port: PortSchema,
		/** The port of this computer, on `127.0.0.1`. */
		localPort: PortSchema,
	})
	.readonly();

const ListedProcessSchema = z
	.strictObject({
		process: ProcessReferenceSchema,
		/** The process of this list that started it; null when that one ended or is not of the terminal. */
		parent: PidSchema.nullable(),
		program: ProgramSchema.min(1),
		command: CommandSchema,
		/** The processor time it used lately, in tenths of a percent of one core; null until two readings saw it. */
		processor: z.number().int().min(0).max(0xffff_ffff).nullable(),
		/** The bytes of memory it alone holds. */
		memory: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
		startedAt: MillisecondsSchema,
		ports: z.array(PortSchema).max(PROCESS_PORTS_MAX).readonly().optional(),
		/** It is the Agent of the terminal. */
		agent: z.boolean().optional(),
		/** It is the terminal's first program, with which the terminal ends. */
		endsTerminal: z.boolean().optional(),
	})
	.readonly();

const TerminalProcessesSchema = z
	.strictObject({
		machine: WorkbenchPlacementSchema,
		presentationId: TerminalPresentationIdSchema,
		/** Oldest first. */
		processes: z.array(ListedProcessSchema).max(PROCESSES_MAX).readonly(),
	})
	.readonly();

const ReportSchema = z.discriminatedUnion('view', [
	z
		.strictObject({
			view: z.literal('ports'),
			/** This computer first, then each machine that runs a terminal of the Session. */
			machines: MachinesSchema,
			/** By machine as `machines` names them, then by port. */
			services: z.array(ServiceSchema).max(SERVICES_MAX).readonly(),
			forwards: z.array(PortForwardSchema).max(FORWARDS_MAX).readonly(),
			/** Present exactly when the request asked for `others`; by machine, then by port. */
			others: z.array(PortHolderSchema).max(HOLDERS_MAX).readonly().optional(),
		})
		.readonly(),
	z
		.strictObject({
			view: z.literal('processes'),
			machines: MachinesSchema,
			terminals: z
				.array(TerminalProcessesSchema)
				.max(SERVICES_MAX)
				.refine(
					(terminals) =>
						terminals.reduce((listed, { processes }) => listed + processes.length, 0) <=
						PROCESSES_MAX,
				)
				.readonly(),
		})
		.readonly(),
]);

const reading = { view: WorkbenchProcessesViewSchema, others: z.boolean() };
const ActionSchema = z.discriminatedUnion('kind', [
	/** The current report, kept up to date while the stream stays open; only a State stream asks it. */
	z.strictObject({ kind: z.literal('watch'), ...reading }).readonly(),
	/** The report from readings taken after this request; only a one-shot request asks it. */
	z.strictObject({ kind: z.literal('read'), ...reading }).readonly(),
	z
		.strictObject({
			kind: z.literal('stop-service'),
			machine: WorkbenchPlacementSchema,
			port: PortSchema,
			process: ProcessReferenceSchema,
			/** The terminal may end with it; without this, a terminal's first program is refused. */
			endTerminal: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('end-process'),
			machine: WorkbenchPlacementSchema,
			process: ProcessReferenceSchema,
			endTerminal: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.enum(['forward', 'unforward']),
			machine: WorkbenchMachineIdSchema,
			port: PortSchema,
		})
		.readonly(),
]);

const identity = {
	protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
	requestId: WorkbenchRequestIdSchema,
	sessionId: SessionIdSchema,
};
export const ProcessesRequestSchema = z
	.strictObject({ ...identity, kind: z.literal('workbench.processes'), action: ActionSchema })
	.readonly();
export const ProcessesResultSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.processes.result'),
		outcome: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('current'), report: ReportSchema }).readonly(),
			/** With `ending`, it was told to end and has a few seconds left before it is made to. */
			z.strictObject({ kind: z.literal('ended'), ending: z.boolean().optional() }).readonly(),
			z.strictObject({ kind: z.literal('forwarded'), forward: PortForwardSchema }).readonly(),
			z.strictObject({ kind: z.literal('unforwarded') }).readonly(),
			z
				.strictObject({
					kind: z.literal('failed'),
					reason: z.enum([
						'denied',
						'unavailable',
						'machine-unreachable',
						'unsupported',
						'gone',
						'not-stoppable',
						'refused',
						'ends-terminal',
						'no-port-free',
					]),
				})
				.readonly(),
		]),
	})
	.readonly();
