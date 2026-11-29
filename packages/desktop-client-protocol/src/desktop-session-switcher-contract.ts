import { z } from 'zod';

/**
 * A Session name as the Client spells it: 1–64 ASCII letters, digits, `.`, `_` and `-`. The Client
 * holds the rest of its rules and refuses a name they reject.
 */
export const DesktopSessionNameSchema = z.string().regex(/^[A-Za-z0-9._-]{1,64}$/u);

/** A display name: at most 64 characters, which UTF-16 spells in at most 128 code units. */
const DesktopSessionLabelSchema = z.string().min(1).max(128);

/** The page's number for one request, which its answer repeats. */
const RequestSchema = z.number().int().positive().max(Number.MAX_SAFE_INTEGER);

/**
 * One Session as the switcher shows it. A Session that reads as neither running nor in a start or
 * stop reads as stopped, since switching to it starts it and says what stops it.
 */
export const DesktopSessionRowSchema = z.strictObject({
	label: DesktopSessionLabelSchema.nullable(),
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
 * when it opens; show another Session in the window, which starts it when it is stopped; and one
 * change to a Session.
 */
export const DesktopSessionsRendererMessageSchema = z.discriminatedUnion('type', [
	z.strictObject({ type: z.literal('desktop-sessions-refresh') }),
	z.strictObject({ session: DesktopSessionNameSchema, type: z.literal('desktop-sessions-switch') }),
	z.strictObject({
		intent: DesktopSessionIntentSchema,
		request: RequestSchema,
		type: z.literal('desktop-sessions-request'),
	}),
]);

export type DesktopSessionRow = z.infer<typeof DesktopSessionRowSchema>;
export type DesktopSessionsMainMessage = z.infer<typeof DesktopSessionsMainMessageSchema>;
export type DesktopSessionsRendererMessage = z.infer<typeof DesktopSessionsRendererMessageSchema>;
