import { z } from 'zod';

import { DesktopRelaunchPlaceSchema } from './desktop-window-update-contract';

/**
 * A Session name as the Client spells it: 1–64 ASCII letters, digits, `.`, `_` and `-`. The Client
 * holds the rest of its rules and refuses a name they reject.
 */
export const DesktopSessionNameSchema = z.string().regex(/^[A-Za-z0-9._-]{1,64}$/u);

/** A display name: at most 64 characters, which UTF-16 spells in at most 128 code units. */
const DesktopSessionLabelSchema = z.string().min(1).max(128);

/** The page's number for one request, which its answer repeats. */
const RequestSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

/** A name an Agent carries: at most 64 characters, which UTF-16 spells in at most 128 code units. */
const DesktopSessionAgentTextSchema = z.string().max(128);

/** An identity as the Server spells it: 32 lowercase hexadecimal digits. */
const DesktopSessionIdentitySchema = z.string().regex(/^[0-9a-f]{32}$/u);

/** A place from 1, as a Panel among its Tab's Panels. */
const DesktopSessionPlaceSchema = z.number().int().min(1).max(1_000_000);

/**
 * One Agent a Session's Server lists, and where its terminal sits: what the switcher's dot and the
 * notifications about a Session the window does not show come from.
 */
const DesktopSessionAgentSchema = z.strictObject({
	agent: DesktopSessionAgentTextSchema.min(1),
	/** The terminal's place among its Panel's child terminals; null for the primary one. */
	child: DesktopSessionPlaceSchema.nullable(),
	completion: z.enum(['acknowledged', 'awaiting-input', 'none']),
	/** The terminal's incarnation, which a terminal that replaces it does not share. */
	generation: DesktopSessionIdentitySchema,
	/** Its Terminal Host's epoch. */
	hostEpoch: DesktopSessionIdentitySchema,
	/** Its terminal within that Terminal Host. */
	hostTerminalId: DesktopSessionIdentitySchema,
	/** The terminal's own label. */
	label: DesktopSessionAgentTextSchema,
	/** The Panel's place among its Tab's Panels. */
	panel: DesktopSessionPlaceSchema,
	presentationId: z.string().min(1).max(128),
	/** Decimal digits that advance when the Agent's label or state changes. */
	sequence: z.string().regex(/^(?:0|[1-9][0-9]{0,19})$/u),
	state: z.enum(['blocked', 'done', 'error', 'idle', 'opening', 'unknown', 'working']),
	tab: DesktopSessionAgentTextSchema,
	workspace: DesktopSessionAgentTextSchema,
});

/**
 * How many of a Session's terminals run on one machine other than this computer, and whether that
 * machine's remote node serves them, as the Session's Server counts them.
 */
const DesktopSessionMachineSchema = z.strictObject({
	machine: z.string().min(1).max(256),
	reachable: z.boolean(),
	terminals: z.number().int().min(1).max(1_000_000),
});

/**
 * One Session as the switcher shows it. A Session that reads as neither running nor in a start or
 * stop reads as stopped, since switching to it starts it and says what stops it.
 */
export const DesktopSessionRowSchema = z.strictObject({
	/** The Agents the Session's Server lists, while one answers and lists them. */
	agents: z.array(DesktopSessionAgentSchema).max(64).nullable(),
	/** Whether it reads as stopped because its Server ended without a stop, while its programs run on. */
	interrupted: z.boolean(),
	label: DesktopSessionLabelSchema.nullable(),
	/**
	 * Its terminals on each remote machine, while its Server answers and says; for a stopped
	 * Session, those its binding record says still run there, none of them reachable.
	 */
	machines: z.array(DesktopSessionMachineSchema).max(64).nullable(),
	name: DesktopSessionNameSchema,
	state: z.enum(['running', 'starting', 'stopped', 'stopping']),
	/** The terminals the Session's Server runs, while one answers. */
	terminals: z.number().int().min(0).max(1_000_000).nullable(),
});

/** What the page asks the Client to do to one Session. */
const DesktopSessionIntentSchema = z.discriminatedUnion('kind', [
	z.strictObject({
		copy: DesktopSessionNameSchema.nullable(),
		kind: z.literal('create'),
		label: DesktopSessionLabelSchema.nullable(),
		name: DesktopSessionNameSchema,
	}),
	z.strictObject({
		kind: z.literal('rename'),
		label: DesktopSessionLabelSchema.nullable(),
		name: DesktopSessionNameSchema,
	}),
	z.strictObject({ kind: z.literal('stop'), name: DesktopSessionNameSchema }),
	z.strictObject({ kind: z.literal('delete'), name: DesktopSessionNameSchema }),
]);

/**
 * What became of one request: `done`; `refused` when nothing changed, with the Client's reason, such
 * as `exists`, `in-use` or `default-session`; `failed` when it could not finish, as a stop that
 * timed out.
 */
const DesktopSessionAnswerSchema = z.strictObject({
	outcome: z.enum(['done', 'failed', 'refused']),
	reason: z.string().max(64).nullable(),
	request: RequestSchema,
	type: z.literal('desktop-sessions-answer'),
});

/**
 * What Main sends the page over the `sessions` port: this computer's Sessions with the one the
 * window shows, whenever either changes, and each request's answer.
 */
export const DesktopSessionsMainMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({
		/** The Session the window shows, by its name. */
		current: DesktopSessionNameSchema,
		sessions: z.array(DesktopSessionRowSchema).max(257),
		type: z.literal('desktop-sessions-changed'),
	}),
	DesktopSessionAnswerSchema,
]);

/**
 * What the page sends Main over the same port: read the Sessions again at once, as the menu does
 * when it opens; show another Session in the window, which starts it when it is stopped, at the
 * place a notification about one of its Agents names; and one change to a Session.
 */
export const DesktopSessionsRendererMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({ type: z.literal('desktop-sessions-refresh') }),
	z.strictObject({
		/** Where the window opens in that Session; null where the Session itself would open. */
		place: DesktopRelaunchPlaceSchema.nullable(),
		session: DesktopSessionNameSchema,
		type: z.literal('desktop-sessions-switch'),
	}),
	z.strictObject({
		intent: DesktopSessionIntentSchema,
		request: RequestSchema,
		type: z.literal('desktop-sessions-request'),
	}),
]);

export type DesktopSessionRow = z.infer<typeof DesktopSessionRowSchema>;
export type DesktopSessionsMainMessage = z.infer<typeof DesktopSessionsMainMessageSchema>;
export type DesktopSessionsRendererMessage = z.infer<typeof DesktopSessionsRendererMessageSchema>;
