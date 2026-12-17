import { z } from 'zod';

/**
 * The lines `orchbee --desktop-pages` writes, as `apps/orchbee/docs/desktop-pages.md` gives them:
 * the operations, unloads and reloads of the page host's inbox, in the shapes `workbench.page-host`
 * (OBWP 91/92) hands them over, whether the process is the page host, what became of a Peek page,
 * how each remote machine's pages reach the network, and what became of a port on a machine.
 */

const ElementSchema = z.number().int().positive();
const TextSchema = z.string();

const IdSchema = z.string().regex(/^[0-9a-f]{32}$/u);

const PageOperatorSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('external') }),
	z.strictObject({
		kind: z.literal('terminal'),
		machine: IdSchema.optional(),
		name: z.string(),
		presentationId: z.string(),
	}),
]);

const PageInputSchema = z.discriminatedUnion('kind', [
	z.strictObject({ element: ElementSchema, kind: z.literal('click') }),
	z.strictObject({ element: ElementSchema, kind: z.literal('fill'), text: TextSchema }),
	z.strictObject({ element: ElementSchema.optional(), kind: z.literal('type'), text: TextSchema }),
	z.strictObject({ element: ElementSchema.optional(), key: z.string(), kind: z.literal('key') }),
	z.strictObject({ element: ElementSchema, kind: z.literal('hover') }),
	z.strictObject({
		element: ElementSchema,
		kind: z.literal('select'),
		values: z.array(TextSchema),
	}),
	z.strictObject({
		direction: z.enum(['down', 'left', 'right', 'up']),
		element: ElementSchema.optional(),
		kind: z.literal('scroll'),
	}),
]);

const PageOperationSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('cdp-close') }),
	z.strictObject({ kind: z.literal('cdp-start') }),
	z.strictObject({
		kind: z.literal('navigate'),
		to: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('back') }),
			z.strictObject({ kind: z.literal('forward') }),
			z.strictObject({ kind: z.literal('reload') }),
			z.strictObject({ kind: z.literal('url'), url: z.string() }),
		]),
	}),
	z.strictObject({ kind: z.literal('read'), source: z.enum(['console', 'snapshot', 'text']) }),
	z.strictObject({ kind: z.literal('screenshot') }),
	z.strictObject({ input: PageInputSchema, kind: z.literal('send') }),
	z.strictObject({
		kind: z.literal('wait'),
		until: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('load') }),
			z.strictObject({ kind: z.literal('text'), text: TextSchema }),
			z.strictObject({ kind: z.literal('url'), pattern: TextSchema }),
		]),
	}),
]);

/** The profile the Server settled for a Peek page: a new Temporary instance gets its own. */
const PageProfileSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('default') }),
	z.strictObject({ kind: z.literal('named'), profileId: IdSchema }),
	z.strictObject({ kind: z.literal('temporary'), temporaryId: IdSchema }),
]);

export const PageHostLineSchema = z.discriminatedUnion('kind', [
	z.strictObject({ attached: z.boolean(), kind: z.literal('host'), version: z.literal(1) }),
	/** Whether Agents may use pages: while they may not, no page keeps or opens a debug connection. */
	z.strictObject({ enabled: z.boolean(), kind: z.literal('agent-pages'), version: z.literal(1) }),
	/** A named profile is being deleted: its logins are cleared on every machine. */
	z.strictObject({ kind: z.literal('profile-clear'), profileId: IdSchema, version: z.literal(1) }),
	z.strictObject({
		contentId: IdSchema,
		kind: z.literal('operation'),
		operation: PageOperationSchema,
		operationId: IdSchema,
		operator: PageOperatorSchema,
		timeoutMs: z.number().int().min(1).max(600_000),
		version: z.literal(1),
	}),
	/** The Server withdrew an operation it handed over that has no answer yet. */
	z.strictObject({ kind: z.literal('withdraw'), operationId: IdSchema, version: z.literal(1) }),
	z.strictObject({
		contentId: IdSchema,
		kind: z.literal('unload'),
		unloadId: IdSchema,
		version: z.literal(1),
	}),
	z.strictObject({
		contentId: IdSchema,
		kind: z.literal('reload'),
		reloadId: IdSchema,
		version: z.literal(1),
	}),
	z.strictObject({
		contentId: IdSchema,
		kind: z.literal('peek-registered'),
		profile: PageProfileSchema,
		request: z.number().int().positive(),
		version: z.literal(1),
	}),
	z.strictObject({
		kind: z.literal('peek-refused'),
		request: z.number().int().positive(),
		version: z.literal(1),
	}),
	/**
	 * A remote machine's front, the loopback SOCKS5 server its pages' proxy names, none while it has
	 * none, and whether the machine is connected, or connected with an Orchbee too old for pages.
	 */
	z.strictObject({
		kind: z.literal('machine'),
		machine: IdSchema,
		proxy: z
			.string()
			.regex(/^127\.0\.0\.1:[1-9]\d{0,4}$/u)
			.nullable(),
		state: z.enum(['online', 'too-old', 'unreachable']),
		version: z.literal(1),
	}),
	/** A remote machine opened the port request `request` asked for, on its own loopback. */
	z.strictObject({
		kind: z.literal('listening'),
		port: z.number().int().min(1).max(65_535),
		request: z.number().int().positive(),
		version: z.literal(1),
	}),
	/** The machine opened no port for request `request`, or the port is gone. */
	z.strictObject({
		kind: z.literal('listen-ended'),
		request: z.number().int().positive(),
		version: z.literal(1),
	}),
]);

export type PageHostLine = z.infer<typeof PageHostLineSchema>;
