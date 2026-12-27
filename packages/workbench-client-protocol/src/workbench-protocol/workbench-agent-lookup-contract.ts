import { z } from 'zod';

import {
	AgentCommandNameSchema,
	AgentConversationPlaceSchema,
} from './workbench-panel-agent-contract';
import {
	SessionIdSchema,
	WORKBENCH_PROTOCOL_VERSION,
	WorkbenchAgentStartProviderSchema,
	WorkbenchDirectoryPathSchema,
	WorkbenchPlacementSchema,
	WorkbenchRequestIdSchema,
} from './workbench-semantic-contract';
import { WorkbenchAgentChoicesSchema } from './workbench-terminal-launch-contract';

/** The most bytes an encoded `workbench.agent-lookup.result` takes. */
export const WORKBENCH_MAXIMUM_ENCODED_AGENT_LOOKUP_RESULT_BYTES = 256 * 1024;

const utf8 = new TextEncoder();
const trim = (value: string) => value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');
/** Words from an Agent's or a person's own files: control-free, not blank, at most `most` bytes. */
const lookupText = (most: number) =>
	z
		.string()
		.refine(
			(value) =>
				trim(value).length > 0 &&
				!/[\p{Cc}\uD800-\uDFFF]/u.test(value) &&
				utf8.encode(value).length <= most,
		);
/** Words of a conversation: `lookupText` that may hold line ends and tabs. */
const lookupProse = (most: number) =>
	z
		.string()
		.refine(
			(value) =>
				trim(value).length > 0 &&
				!/[\p{Cc}\uD800-\uDFFF]/u.test(value.replace(/[\t\n]/gu, '')) &&
				utf8.encode(value).length <= most,
		);
const unique = <Item>(items: readonly Item[], key: (item: Item) => string) =>
	new Set(items.map(key)).size === items.length;

/** What a conversation view asks of an Agent before a run or beside one. */
const AgentLookupSchema = z
	.strictObject({
		kind: z.enum(['start-options', 'commands', 'conversations']),
		providerId: WorkbenchAgentStartProviderSchema,
		machine: WorkbenchPlacementSchema,
		folder: WorkbenchDirectoryPathSchema,
	})
	.readonly();
/** One lookup of an Agent: its start options, its commands or its earlier conversations. */
export type WorkbenchAgentLookup = z.output<typeof AgentLookupSchema>;

const CHOICE_ORDER = ['model', 'mode', 'conversation'] as const;
/** A model an Agent lists, with the effort it thinks with where its id names one. */
const AgentLookupModelSchema = z
	.strictObject({
		id: WorkbenchAgentChoicesSchema.unwrap().shape.model.unwrap(),
		label: lookupText(128),
		family: lookupText(128),
		effort: z.enum(['none', 'minimal', 'low', 'medium', 'high', 'xhigh', 'max']).nullable(),
		default: z.boolean(),
	})
	.readonly();
const AgentStartOptionsSchema = z
	.strictObject({
		takes: z
			.array(z.enum(CHOICE_ORDER))
			.max(3)
			.refine((takes) =>
				takes.every((choice, index) => {
					const before = takes[index - 1];
					return (
						before === undefined || CHOICE_ORDER.indexOf(before) < CHOICE_ORDER.indexOf(choice)
					);
				}),
			)
			.readonly(),
		models: z
			.array(AgentLookupModelSchema)
			.max(128)
			.refine(
				(models) =>
					unique(models, ({ id }) => id) && models.filter((model) => model.default).length <= 1,
			)
			.readonly()
			.nullable(),
		modes: z
			.array(WorkbenchAgentChoicesSchema.unwrap().shape.mode.unwrap())
			.max(4)
			.refine((modes) => unique(modes, (mode) => mode))
			.readonly(),
	})
	.readonly();

/** A command an Agent's `/` takes; a built-in one has no description, whose words are the Client's. */
const AgentLookupCommandSchema = z
	.strictObject({
		name: AgentCommandNameSchema,
		argumentHint: lookupText(128).nullable(),
		kind: z.enum(['built-in', 'user-command', 'skill', 'plugin']),
		description: lookupText(1024).nullable(),
	})
	.refine(({ description, kind }) => kind !== 'built-in' || description === null)
	.readonly();
const AgentCommandListSchema = z
	.strictObject({
		commands: z
			.array(AgentLookupCommandSchema)
			.max(256)
			.refine((commands) => unique(commands, ({ name }) => name))
			.readonly(),
		/** Some of the person's own commands could not be read. */
		partial: z.boolean(),
	})
	.readonly();

/** What was said last in a conversation, each the start of it; at least one of the two is there. */
const AgentLookupExchangeSchema = z
	.strictObject({
		/**
		 * The person's last message that is more than a slash command; null where the Server did not
		 * read as far back as it.
		 */
		message: lookupProse(1024).nullable(),
		/** What the Agent answered to it, in Markdown; null while there is none. */
		answer: lookupProse(3072).nullable(),
	})
	.refine(({ answer, message }) => answer !== null || message !== null)
	.readonly();
/** An earlier conversation of the Agent's in the folder. */
const AgentLookupConversationSchema = z
	.strictObject({
		id: WorkbenchAgentChoicesSchema.unwrap().shape.conversationId.unwrap(),
		title: lookupText(512).nullable(),
		/** Unix milliseconds by the clock of the Agent's machine. */
		lastActive: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
		/** Where the Agent has it open now; absent where it has not, and where that cannot be told. */
		openIn: AgentConversationPlaceSchema.optional(),
		/** Absent where nothing can be told of it. */
		last: AgentLookupExchangeSchema.optional(),
	})
	.readonly();
const AgentConversationListSchema = z
	.strictObject({
		conversations: z
			.array(AgentLookupConversationSchema)
			.max(200)
			.refine(
				(conversations) =>
					unique(conversations, ({ id }) => id) &&
					conversations.every(
						(conversation, index) =>
							index === 0 || (conversations[index - 1]?.lastActive ?? 0) >= conversation.lastActive,
					),
			)
			.readonly(),
		/** Older conversations of the folder were left out. */
		more: z.boolean(),
	})
	.readonly();

const identity = {
	protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
	requestId: WorkbenchRequestIdSchema,
	sessionId: SessionIdSchema,
};
export const AgentLookupRequestSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.agent-lookup'),
		lookup: AgentLookupSchema,
	})
	.readonly();
const AgentLookupOutcomeSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('start-options'), options: AgentStartOptionsSchema }).readonly(),
	z.strictObject({ kind: z.literal('commands'), commands: AgentCommandListSchema }).readonly(),
	z
		.strictObject({ kind: z.literal('conversations'), conversations: AgentConversationListSchema })
		.readonly(),
	/**
	 * `unavailable`: the machine or the Agent cannot be asked now; `unsupported`: the Server does not
	 * look this up for that Agent or machine.
	 */
	z
		.strictObject({
			kind: z.literal('failed'),
			reason: z.enum(['denied', 'unavailable', 'unsupported']),
		})
		.readonly(),
]);
/** What one lookup of an Agent answered. */
export type WorkbenchAgentLookupOutcome = z.output<typeof AgentLookupOutcomeSchema>;
export const AgentLookupResultSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.agent-lookup.result'),
		outcome: AgentLookupOutcomeSchema,
	})
	.readonly();
