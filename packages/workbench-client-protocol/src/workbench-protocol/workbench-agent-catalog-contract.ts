import { z } from 'zod';
import {
	SessionIdSchema,
	WorkbenchAgentStartProviderSchema,
	WorkbenchPlacementSchema,
	WorkbenchRequestIdSchema,
	WorkbenchRevisionSchema,
	WORKBENCH_PROTOCOL_VERSION,
	type WorkbenchAgentStartProvider,
} from './workbench-semantic-contract';

/** Thirty-seven rows of display text and the Recent list, with room for the catalog to grow. */
export const WORKBENCH_MAXIMUM_ENCODED_AGENT_CATALOG_BYTES = 32 * 1024;
const utf8 = new TextEncoder();
const STARTABLE_PROVIDERS = WorkbenchAgentStartProviderSchema.options;
/**
 * The startable providers that joined the catalog after a release sealed its rows. A Server names
 * each only to a Client whose handshake answer lists that provider's own capability, such as
 * `agent-provider-doubao`, so a catalog may lack any of them.
 */
const NEGOTIATED_PROVIDERS: ReadonlySet<WorkbenchAgentStartProvider> = new Set(['doubao']);

const AgentCatalogEntrySchema = z
	.strictObject({
		providerId: WorkbenchAgentStartProviderSchema,
		/** The provider's product name, never translated. */
		productName: z
			.string()
			.min(1)
			.refine((name) => utf8.encode(name).byteLength <= 64 && !/\p{Cc}/u.test(name)),
		/** The command and its fixed arguments joined by one space; display only. */
		command: z.string().regex(/^[ -~]{1,128}$/u),
		state: z.enum(['found', 'not-found', 'cant-check', 'checking', 'unknown']),
	})
	.readonly();

const WorkbenchAgentCatalogSchema = z
	.strictObject({
		/** Starts at 1 and advances on any change of the other members. */
		revision: WorkbenchRevisionSchema.refine((revision) => revision !== '0'),
		/** Whether the machine can start Agents at all. */
		startable: z.boolean(),
		lookup: z
			.strictObject({
				status: z.enum(['running', 'complete', 'failed', 'unsupported']),
				/** Unix milliseconds of the last completed lookup; null while none has completed. */
				checkedAt: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).nullable(),
			})
			.readonly(),
		/** The providers started most recently, newest first, one each. */
		recent: z
			.array(WorkbenchAgentStartProviderSchema)
			.max(8)
			.refine((recent) => new Set(recent).size === recent.length)
			.readonly(),
		/** One row per startable provider, in catalog order; a negotiated provider may have none. */
		agents: z
			.array(AgentCatalogEntrySchema)
			.max(64)
			.refine((agents) => {
				let next = 0;
				for (const provider of STARTABLE_PROVIDERS) {
					if (agents[next]?.providerId === provider) next += 1;
					else if (!NEGOTIATED_PROVIDERS.has(provider)) return false;
				}
				return next === agents.length;
			})
			.readonly(),
	})
	.readonly();
/** The Agent catalog of one of the Session's machines as the Server publishes it. */
export type WorkbenchAgentCatalog = z.output<typeof WorkbenchAgentCatalogSchema>;

const identity = {
	protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
	requestId: WorkbenchRequestIdSchema,
	sessionId: SessionIdSchema,
};
export const AgentCatalogRequestSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.agent-catalog'),
		/** `refresh` also asks for a new lookup; both answer with the catalog as it stands. */
		action: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('current') }).readonly(),
			z.strictObject({ kind: z.literal('refresh') }).readonly(),
		]),
		/**
		 * The machine whose Agents are asked for; absent for the Session's own computer. Sent only to a
		 * Server whose answer lists `agent-conversation-machines`.
		 */
		machine: WorkbenchPlacementSchema.optional(),
	})
	.readonly();
export const AgentCatalogResultSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.agent-catalog.result'),
		outcome: z.discriminatedUnion('kind', [
			z
				.strictObject({ kind: z.literal('current'), catalog: WorkbenchAgentCatalogSchema })
				.readonly(),
			z
				.strictObject({ kind: z.literal('failed'), reason: z.enum(['denied', 'unavailable']) })
				.readonly(),
		]),
	})
	.readonly();
