import { z } from 'zod';
import {
	SessionIdSchema,
	WorkbenchPlacementSchema,
	WorkbenchRequestIdSchema,
	WORKBENCH_PROTOCOL_VERSION,
} from './workbench-semantic-contract';

/** The most machines a result names: a Session's catalog holds no more, and this computer. */
const MACHINES_MAX = 65;
const ROWS_MAX = 60_000;
const TITLES_MAX = 128;
const OFFSETS_MAX = 256;
const MODELS_MAX = 1024;
const LIMITS_MAX = 512;
const ACCOUNTS_MAX = 512;
const ASKS_MAX = 16;
const WINDOWS_MAX = 16;
const REACHED_MAX = 32;
const NAME_BYTES_MAX = 255;
const TITLE_BYTES_MAX = 256;
const FOLDER_BYTES_MAX = 4096;
const UINT32_MAX = 0xffff_ffff;
/** A clock is never further from UTC than this. */
const OFFSET_MINUTES_MAX = 18 * 60;
/** A window that is used up, in hundredths of a percent. */
const USED_UP = 10_000;
/** A bound above the longest `workbench.usage`, as the Rust binding declares it. */
export const WORKBENCH_MAXIMUM_ENCODED_USAGE_REQUEST_BYTES = 128 * 1024;

const encoder = new TextEncoder();

/** A text of 1 to `maximum` UTF-8 bytes without control characters. */
function text(maximum: number) {
	return z
		.string()
		.min(1)
		.refine((value) => !/\p{Cc}/u.test(value), 'It holds no control characters')
		.refine(
			// No character takes more than three bytes for each unit of its length.
			(value) => value.length * 3 <= maximum || encoder.encode(value).byteLength <= maximum,
			'It exceeds its UTF-8 byte limit',
		);
}
const NameSchema = text(NAME_BYTES_MAX);
const CountSchema = z.number().int().min(0).max(Number.MAX_SAFE_INTEGER);

/**
 * One value for each row of the table: whole numbers from 0 to `maximum`. It is checked in one pass,
 * since a schema for every value would take longer than reading the whole answer.
 */
function column(maximum: number) {
	return z.custom<readonly number[]>(
		(value) =>
			Array.isArray(value) &&
			value.length <= ROWS_MAX &&
			value.every((entry) => Number.isSafeInteger(entry) && entry >= 0 && entry <= maximum),
		'It holds other values than its column admits',
	);
}
const CountsSchema = column(Number.MAX_SAFE_INTEGER);

/** The table, one value of each column for each row, ordered by time. */
const RowsSchema = z
	.strictObject({
		/** When the row begins, in minutes from 1970-01-01 00:00 on the clock that was asked for. */
		minute: column(UINT32_MAX),
		/** An index into `conversations`. */
		conversation: CountsSchema,
		/** An index into `models`. */
		model: CountsSchema,
		/** 1 for what sub-agents used, 0 for the conversation itself. */
		subagent: column(1),
		answers: CountsSchema,
		input: CountsSchema,
		cacheWrite: CountsSchema,
		cacheWriteHour: CountsSchema,
		cacheRead: CountsSchema,
		output: CountsSchema,
		/** The part of `output` the model wrote for itself. */
		reasoning: CountsSchema,
		/** What the row costs beyond its tokens' list price, in millionths of a US dollar. */
		cost: CountsSchema,
	})
	.refine(
		(rows) => Object.values(rows).every(({ length }) => length === rows.minute.length),
		'Every column has a value for every row',
	)
	.refine(
		({ minute }) =>
			minute.every((value, index) => index === 0 || value >= (minute[index - 1] ?? 0)),
		'The rows are ordered by time',
	)
	.readonly();

const RateSchema = z.number().min(0);
/**
 * A model as it is charged: the same model at another price is another entry, as when its price
 * changed on a day.
 */
const ModelSchema = z
	.strictObject({
		/** The provider's name of the model. */
		id: NameSchema,
		/**
		 * The service it was asked from, when that was not the provider's usual one: `fast` is faster
		 * and dearer, `ultrafast` more so, `flex` slower and cheaper.
		 */
		speed: z.enum(['fast', 'ultrafast', 'flex']).optional(),
		/** With prompts so long that they cost more. */
		long: z.boolean().optional(),
		/**
		 * How many times the price of the provider's usual service `price` is, when `speed` has a
		 * price of its own.
		 */
		multiple: z.number().positive().optional(),
		/** How its rows are charged. The `cost` of a row is added in every case. */
		price: z.discriminatedUnion('kind', [
			/** The provider's list price, in US dollars for a million tokens of each kind. */
			z
				.strictObject({
					kind: z.literal('listed'),
					input: RateSchema,
					cacheWrite: RateSchema,
					cacheWriteHour: RateSchema,
					cacheRead: RateSchema,
					output: RateSchema,
				})
				.readonly(),
			/** The Agent wrote down what each answer cost, and the rows' `cost` is that. */
			z.strictObject({ kind: z.literal('recorded') }).readonly(),
			/** No price is known. */
			z.strictObject({ kind: z.literal('unknown') }).readonly(),
		]),
	})
	.readonly();

/** Where conversations started: a repository, or a folder that is in none. */
const ProjectSchema = z.strictObject({ name: NameSchema, path: text(FOLDER_BYTES_MAX) }).readonly();

/** An account of an Agent's provider, as far as the machine can tell one from another. */
const AccountSchema = z
	.strictObject({
		/** The canonical Agent provider id. */
		agent: NameSchema,
		/**
		 * Names the account on every machine it is used on, and tells nothing else of it. It is absent
		 * where the records say no more than the Agent's folder, which then stands for the account.
		 */
		id: NameSchema.optional(),
		/**
		 * The Agent's own folder, such as `.claude-work`: a person who keeps two accounts of one Agent
		 * apart gives each its folder. A second account of one folder has a number behind it.
		 */
		name: NameSchema,
	})
	.readonly();

/**
 * One conversation, or several whose rows were added up. One that went on with another account is
 * here once for each.
 */
const ConversationSchema = z
	.strictObject({
		/** The canonical Agent provider id. */
		agent: NameSchema,
		/** An index into `accounts`; absent when nothing says whose the conversation is. */
		account: CountSchema.optional(),
		/** An index into `projects`; absent when the records name no folder. */
		project: CountSchema.optional(),
		/**
		 * The linked worktree of the project it started in, by the name of its folder; absent for the
		 * repository's own checkout and for a folder that is in no repository.
		 */
		worktree: NameSchema.optional(),
		/** The Agent's id of the conversation; absent for several added up. */
		id: NameSchema.optional(),
	})
	.readonly();

/** What a provider allows one account of an Agent, as the Agent was last told. */
const LimitsSchema = z
	.strictObject({
		/** An index into `accounts`. */
		account: CountSchema,
		/** The provider's name of the plan. */
		plan: NameSchema.optional(),
		/** When the Agent was told, in Unix milliseconds. */
		at: CountSchema,
		/** The allowances that fill up and start again. */
		windows: z
			.array(
				z
					.strictObject({
						/** How long it lasts, in minutes: 300 for five hours, 10080 for a week. */
						minutes: CountSchema.max(UINT32_MAX).optional(),
						/** The models it is for, when it is not for all. */
						models: NameSchema.optional(),
						/** How much of it is used, in hundredths of a percent; absent when nothing says so. */
						used: CountSchema.max(USED_UP).optional(),
						/** When it starts again, in Unix milliseconds. */
						resetsAt: CountSchema.optional(),
						/** The last times it was used up and when it started again after that, oldest first. */
						reached: z
							.array(z.strictObject({ at: CountSchema, resetsAt: CountSchema }).readonly())
							.max(REACHED_MAX)
							.readonly(),
					})
					.readonly(),
			)
			.max(WINDOWS_MAX)
			.readonly(),
	})
	.readonly();

/** What a machine's Agents used, and what their providers still allow them. */
const ReportSchema = z
	.strictObject({
		/** Names this state of the report. */
		version: NameSchema,
		/**
		 * How many bytes of the records are read, while some are not read yet; the newest come first.
		 * There is no `total` until they were looked for.
		 */
		progress: z.strictObject({ read: CountSchema, total: CountSchema }).readonly().optional(),
		/** How many records are there that could not be read. */
		unread: CountSchema.max(UINT32_MAX),
		/** The Agents that had deleted some of their records before anybody counted them. */
		missing: z
			.array(
				z
					.strictObject({
						agent: NameSchema,
						/** Some of what it used before this may be missing, in Unix milliseconds. */
						before: CountSchema,
					})
					.readonly(),
			)
			.readonly(),
		/** The day the prices were looked up, as `YYYY-MM-DD`. */
		priced: z.string().length(10),
		models: z.array(ModelSchema).max(MODELS_MAX).readonly(),
		projects: z.array(ProjectSchema).readonly(),
		accounts: z.array(AccountSchema).readonly(),
		conversations: z.array(ConversationSchema).readonly(),
		/**
		 * The first minute, counted as the rows count them, whose rows are of five minutes. Those
		 * before it are of whole hours.
		 */
		fineFrom: CountSchema.max(UINT32_MAX),
		rows: RowsSchema,
		limits: z.array(LimitsSchema).max(LIMITS_MAX).readonly(),
	})
	.refine(
		({ accounts, conversations, limits, models, projects, rows }) =>
			conversations.every(
				({ account, project }) =>
					(account === undefined || account < accounts.length) &&
					(project === undefined || project < projects.length),
			) &&
			limits.every(({ account }) => account < accounts.length) &&
			rows.conversation.every((index) => index < conversations.length) &&
			rows.model.every((index) => index < models.length),
		'Every index names an entry',
	)
	.readonly();

/** What the providers still allow each account, without the report. */
const AllowancesSchema = z
	.strictObject({
		/** Names this state of it. */
		version: NameSchema,
		/** Those of the Agents that are told of limits; one whose limits nobody told stands here alone. */
		accounts: z.array(AccountSchema).max(ACCOUNTS_MAX).readonly(),
		/** Without the windows that started again since: how much of those is used nobody said. */
		limits: z.array(LimitsSchema).max(LIMITS_MAX).readonly(),
		/** The Agents, by their canonical provider ids, whose own command can be asked on this machine. */
		asks: z.array(NameSchema).max(ASKS_MAX).readonly(),
	})
	.refine(
		({ accounts, limits }) => limits.every(({ account }) => account < accounts.length),
		'Every index names an entry',
	)
	.readonly();

const MachinesSchema = z.array(WorkbenchPlacementSchema).max(MACHINES_MAX).readonly();

const QuestionSchema = z.discriminatedUnion('kind', [
	/** The whole report, its rows by the clock `offsets` describes. */
	z
		.strictObject({
			kind: z.literal('report'),
			/** How far local time is from UTC, oldest first; the first also holds for all time before it. */
			offsets: z
				.array(
					z
						.strictObject({
							/** The instant it holds from, in Unix seconds. */
							from: z.number().int().min(Number.MIN_SAFE_INTEGER).max(Number.MAX_SAFE_INTEGER),
							/** Minutes east of UTC. */
							minutes: z.number().int().min(-OFFSET_MINUTES_MAX).max(OFFSET_MINUTES_MAX),
						})
						.readonly(),
				)
				.min(1)
				.max(OFFSETS_MAX)
				.refine(
					(offsets) =>
						offsets.every(({ from }, index) => {
							const earlier = offsets[index - 1];
							return earlier === undefined || earlier.from < from;
						}),
					'The offsets ascend',
				)
				.readonly(),
			/**
			 * The version of the report the Client has, which needs no second copy. Without one the
			 * answer is what the machine knows already, and what is new comes with the next.
			 */
			known: NameSchema.optional(),
		})
		.readonly(),
	/** The titles of the conversations `ids` of `agent`. */
	z
		.strictObject({
			kind: z.literal('titles'),
			agent: NameSchema,
			ids: z.array(NameSchema).max(TITLES_MAX).readonly(),
		})
		.readonly(),
	/**
	 * What the providers still allow each account, as far as the Agents were told. It costs next to
	 * nothing to answer, so a Client may ask often.
	 */
	z
		.strictObject({
			kind: z.literal('limits'),
			/** The version of the answer the Client has, which needs no second copy. */
			known: NameSchema.optional(),
		})
		.readonly(),
	/**
	 * The same, after the Agent's own command for it ran, which asks the provider and may take longer
	 * than a minute. The account is one that an answer named.
	 */
	z
		.strictObject({
			kind: z.literal('ask'),
			agent: NameSchema,
			/** The account's `name`. */
			account: NameSchema,
			id: NameSchema.optional(),
			/**
			 * Who has it asked: a `person` by a press of their own, or the `clock` of a window in sight,
			 * while an Agent that uses the account is open and was told nothing new for a while.
			 */
			by: z.enum(['person', 'clock']),
		})
		.readonly(),
]);

const AnswerSchema = z.discriminatedUnion('kind', [
	/** The report, or what the providers allow, is still what the question knows. */
	z.strictObject({ kind: z.literal('unchanged') }).readonly(),
	z.strictObject({ kind: z.literal('report'), report: ReportSchema }).readonly(),
	/** The titles in the order they were asked for, null for a conversation without one. */
	z
		.strictObject({
			kind: z.literal('titles'),
			titles: z.array(text(TITLE_BYTES_MAX).nullable()).max(TITLES_MAX).readonly(),
		})
		.readonly(),
	z.strictObject({ kind: z.literal('limits'), limits: AllowancesSchema }).readonly(),
	/** What is known now that the Agent's command said what it had to say. */
	z.strictObject({ kind: z.literal('asked'), limits: AllowancesSchema }).readonly(),
	/** The Agent's command did not run, or did not say what the account may use. */
	z
		.strictObject({
			kind: z.literal('refused'),
			/**
			 * `signed-out`: the Agent is not signed in to that account now. `no-plan`: the account has no
			 * plan whose limits its provider tells. `too-soon`: it ran a short while ago, and what it said
			 * then is what is known. `outdated`: the Agent there is older than the first version whose
			 * command is run for this. `person-only`: it would start programs that the person set up for
			 * the Agent, so it runs for a press of theirs alone.
			 */
			reason: z.enum(['signed-out', 'no-plan', 'too-soon', 'outdated', 'person-only', 'failed']),
			/** When a press may run it again, in Unix milliseconds. */
			until: CountSchema.optional(),
		})
		.readonly(),
]);

const identity = {
	protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
	requestId: WorkbenchRequestIdSchema,
	sessionId: SessionIdSchema,
};
export const UsageRequestSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.usage'),
		/** Asks one machine, so that a slow one holds up only its own answer. */
		action: z
			.strictObject({
				kind: z.literal('ask'),
				machine: WorkbenchPlacementSchema,
				question: QuestionSchema,
			})
			.readonly(),
	})
	.readonly();
export const UsageResultSchema = z
	.strictObject({
		...identity,
		kind: z.literal('workbench.usage.result'),
		outcome: z.discriminatedUnion('kind', [
			z
				.strictObject({
					kind: z.literal('answered'),
					/** Every machine a Client can ask now, this computer first. */
					machines: MachinesSchema,
					answer: AnswerSchema,
				})
				.readonly(),
			z
				.strictObject({
					kind: z.literal('failed'),
					/** As in `answered`; empty where the Session itself does not answer. */
					machines: MachinesSchema,
					reason: z.enum(['denied', 'unavailable', 'machine-unreachable', 'unsupported']),
				})
				.readonly(),
		]),
	})
	.readonly();
