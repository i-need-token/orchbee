import { z } from 'zod';
import {
	SessionIdSchema,
	TerminalPresentationIdSchema,
	WORKBENCH_PROTOCOL_VERSION,
	WorkbenchAgentStartProviderSchema,
	WorkbenchRequestIdSchema,
	WorkbenchRevisionSchema,
	WorkbenchPanelIdSchema,
	WorkbenchDirectoryPathSchema,
	WorkbenchPresentationBindingSchema,
} from './workbench-semantic-contract';

export const WORKBENCH_MAXIMUM_ENCODED_PANEL_AGENT_RESULT_BYTES = 512 * 1024;
export const WORKBENCH_MAXIMUM_ENCODED_PANEL_AGENT_REQUEST_BYTES = 640 * 1024;
/** `opening`: the Agent process is seen and its screen is not yet recognised; only the Server publishes it. */
export const PanelAgentStateSchema = z.enum([
	'idle',
	'working',
	'blocked',
	'done',
	'error',
	'unknown',
	'opening',
]);
const PanelAgentReportStateSchema = PanelAgentStateSchema.exclude(['opening']);
const PanelAgentDispositionSchema = z.enum(['applied', 'ignored']);
const trim = (value: string) => value.replace(/^\p{White_Space}+|\p{White_Space}+$/gu, '');
const label = z.string().refine((value) => trim(value).length > 0);
const normalizedLabel = label.refine((value) => trim(value) === value);
const optionalString = z
	.string()
	.nullish()
	.transform((value) => value ?? undefined);
const optionalSequence = WorkbenchRevisionSchema.nullish().transform((value) => value ?? undefined);
const PanelAgentReportSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('state'),
			source: z.string(),
			agent: label,
			state: PanelAgentReportStateSchema,
			message: optionalString,
			sequence: optionalSequence,
		})
		.readonly(),
	z
		.strictObject({ kind: z.literal('clear'), source: optionalString, sequence: optionalSequence })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('release'),
			source: z.string(),
			agent: label,
			sequence: optionalSequence,
		})
		.readonly(),
]);
const hostIdentity = z
	.string()
	.regex(/^[0-9a-f]{32}$/u)
	.refine((s) => s !== '00000000000000000000000000000000');
export const TerminalAgentBindingSchema = z
	.strictObject({
		presentationId: TerminalPresentationIdSchema,
		generation: hostIdentity,
		hostEpoch: hostIdentity,
		hostTerminalId: hostIdentity,
	})
	.readonly();
/** The Server's routine-confirmation choice for one Agent: off, this run only, or every Agent of its type. */
const AgentConfirmationChoiceSchema = z.enum(['off', 'run', 'agent-type']);
const AgentConfirmationWaitSchema = z.enum([
	'leaves-workspace',
	'home-workspace',
	'protected-file',
	'not-understood',
	'not-visible',
	'marked-dangerous',
	'not-answered',
	'person',
	'changing',
	'repeating',
	'answered',
	'host-too-old',
]);
const AgentConfirmationPressSchema = z
	.strictObject({
		serial: z.number().int().min(1).max(4294967295),
		kind: z.enum(['command', 'create', 'edit']),
		text: z
			.string()
			.refine(
				(v) => v.length > 0 && !/\p{Cc}/u.test(v) && new TextEncoder().encode(v).length <= 512,
			),
	})
	.readonly();
/** An Agent's confirmation view: a label of at most 64 UTF-8 bytes; an offer only while the choice is off. */
const AgentConfirmationViewSchema = z
	.strictObject({
		agent: normalizedLabel.refine((v) => new TextEncoder().encode(v).length <= 64),
		choice: AgentConfirmationChoiceSchema,
		offer: z.boolean(),
		wait: AgentConfirmationWaitSchema.nullable(),
		pressed: AgentConfirmationPressSchema.nullable(),
		stopped: z.boolean(),
	})
	.refine((view) => !view.offer || view.choice === 'off')
	.readonly();
/** One requested Presentation; a confirmation view needs the Presentation's binding. */
const PresentationConfirmationRowSchema = z
	.strictObject({
		presentationId: TerminalPresentationIdSchema,
		binding: WorkbenchPresentationBindingSchema.nullable(),
		confirmation: AgentConfirmationViewSchema.nullable(),
	})
	.refine((row) => row.confirmation === null || row.binding !== null)
	.readonly();
/** The name of a phase or a reason that a later Server gives and this Client does not know. */
const laterName = z
	.string()
	.max(64)
	.regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/u)
	.transform(() => 'unknown' as const);
const quotaResumeNumber = z.number().int().min(1).max(Number.MAX_SAFE_INTEGER);
/** One usage-limit notice that ends an Agent's conversation, and whether the Agent goes on by itself. */
const QuotaResumeViewSchema = z
	.strictObject({
		/** Names the notice, so that a choice about it never meets a later one. */
		notice: quotaResumeNumber,
		phase: z.enum(['offered', 'waiting', 'held', 'called-off', 'stopped']).or(laterName),
		/**
		 * Why it will not go on by itself, or could not; present with `stopped`, and with an `offered`
		 * where a person should know it before they ask.
		 */
		stop: z
			.enum([
				'may-be-old',
				'no-time',
				'too-far',
				'clock-change',
				'no-time-zone',
				'prompt-removed',
				'person-input',
				'person-busy',
				'scrolled-away',
				'not-sent',
				'unconfirmed',
				'host-too-old',
				'not-ready',
			])
			.or(laterName)
			.nullable(),
		/** When it goes on, in Unix milliseconds; null where it cannot, whatever a person asks. */
		at: quotaResumeNumber.nullable(),
		/** That time has come, by the Server's clock. */
		due: z.boolean(),
		/** The input box holds text, which is sent as it stands in place of the prompt. */
		draft: z.boolean(),
		/** The prompt, one line shortened with an ellipsis. */
		prompt: z
			.string()
			.refine(
				(v) => v.length > 0 && !/\p{Cc}/u.test(v) && new TextEncoder().encode(v).length <= 256,
			),
	})
	.refine((view) => {
		if (view.phase === 'unknown') return true;
		if (view.phase === 'stopped') return view.stop !== null;
		return view.at !== null && (view.phase === 'offered' || view.stop === null);
	})
	.readonly();
/** One requested Presentation; a resume needs the Presentation's binding. */
const PresentationQuotaResumeRowSchema = z
	.strictObject({
		presentationId: TerminalPresentationIdSchema,
		binding: WorkbenchPresentationBindingSchema.nullable(),
		resume: QuotaResumeViewSchema.nullable(),
	})
	.refine((row) => row.resume === null || row.binding !== null)
	.readonly();
const conversationPath = z
	.string()
	.refine(
		(v) => v.length > 0 && !v.includes('\u0000') && new TextEncoder().encode(v).length <= 4096,
	);
/** An Agent's own identity of a conversation. */
const AgentConversationIdSchema = z.string().regex(/^[0-9A-Za-z_-]{1,128}$/u);
/** The start of another conversation's record that a forked conversation goes on from. */
const EarlierConversationSchema = z
	.strictObject({
		conversationId: AgentConversationIdSchema,
		record: conversationPath,
		directory: conversationPath,
		/** How much of the record's start, whole lines, came before the fork. */
		bytes: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER),
	})
	.readonly();
/**
 * Where a conversation ends whose records may go on with steps it no longer has: the last step it has,
 * as they count them, and how many bytes its own record held then, none without one. A longer record
 * tells by itself where it goes on from.
 */
const AgentConversationEndSchema = z
	.strictObject({
		step: z.number().int().min(0).max(0xffff_ffff),
		bytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
	})
	.readonly();
/** A command's name without its slash, as the Agent's `commands` lookup lists it. */
export const AgentCommandNameSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_:.-]{0,63}$/u);
/** The Agent whose conversation it is. */
const AgentConversationProviderSchema = z.enum(['claude-code', 'codex', 'antigravity']);
/** A conversation by the Agent's own identity of it. */
const AgentConversationNameSchema = z
	.strictObject({
		provider: AgentConversationProviderSchema,
		conversationId: AgentConversationIdSchema,
	})
	.readonly();
/**
 * Where an Agent has a conversation open: in the terminal of a Presentation, or on its way back into
 * it there, or in a terminal the Session does not hold.
 */
export const AgentConversationPlaceSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('presentation'),
			presentationId: TerminalPresentationIdSchema,
		})
		.readonly(),
	z.strictObject({ kind: z.literal('outside') }).readonly(),
]);
/**
 * The record the Agent in a Presentation's terminal writes now, on the terminal's machine, or why
 * there is none; `directory` holds the record's parts, such as a subagent's own record.
 */
const AgentConversationSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('located'),
			provider: AgentConversationProviderSchema,
			conversationId: AgentConversationIdSchema,
			/**
			 * Whether the Agent is in the conversation, comes back to it, as the Session resumes it after a
			 * restart or a person had it opened again there, or left the terminal, where none runs now;
			 * `unsettled` until the Session has seen which.
			 */
			agent: z.enum(['here', 'returning', 'left', 'unsettled']),
			/** Null only while a forked conversation has none of its own. */
			record: conversationPath.nullable(),
			directory: conversationPath.nullable(),
			/**
			 * Unix milliseconds by the clock of the terminal's machine; null when it cannot be told and
			 * while the Agent is not in the conversation.
			 */
			agentStartedAt: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).nullable(),
			/** The parts of other conversations' records it goes on from, the oldest first. */
			earlier: z.array(EarlierConversationSchema).max(16).readonly(),
			/**
			 * Where another run of the same Agent has the conversation open too, which this one opened
			 * after it: neither knows what the other is sent. Absent where none has, and where that cannot
			 * be told.
			 */
			alsoOpenIn: AgentConversationPlaceSchema.optional(),
			/**
			 * Where the conversation ends while nothing came in it since its person went back in it or it
			 * was forked, by an Agent whose record tells of that only with the next step.
			 */
			endsAt: AgentConversationEndSchema.optional(),
		})
		.refine(({ earlier, record }) => record !== null || earlier.length > 0)
		.refine(({ endsAt, record }) => record !== null || endsAt === undefined || endsAt.bytes === 0)
		.refine(({ agent, alsoOpenIn }) => alsoOpenIn === undefined || agent === 'here')
		.readonly(),
	z
		.strictObject({
			kind: z.literal('absent'),
			reason: z.enum([
				'no-agent',
				'returning',
				'unsettled',
				'unsupported-agent',
				'not-started',
				'deleted',
				'not-found',
				'shared-directory',
				'other-machine',
			]),
		})
		.readonly(),
]);
const encodedBytes = (value: string) => new TextEncoder().encode(value).length;
/** What an Agent answered last, exactly as it wrote it, or why that is not given. */
const AgentLastAnswerSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('given'),
			text: z.string().refine((value) => value.length > 0 && encodedBytes(value) <= 64 * 1024),
			/** How many UTF-8 bytes of the answer's end `text` leaves out. */
			omittedBytes: z.number().int().min(0).max(Number.MAX_SAFE_INTEGER),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('absent'),
			reason: z.enum([
				'not-starter',
				'unsupported-agent',
				'unfinished',
				'not-found',
				'unreachable',
			]),
		})
		.readonly(),
]);
/** No Agent starts itself. */
const startsAnother = (action: { presentationId: string; starterPresentationId: string }) =>
	action.presentationId !== action.starterPresentationId;
/** Not blank, well formed, no control character but a tab or a line break, and `bytes` at most. */
const isWrittenText = (value: string, bytes: number) =>
	trim(value).length > 0 &&
	!/[\p{Cc}\uD800-\uDFFF]/u.test(value.replace(/[\t\n]/gu, '')) &&
	encodedBytes(value) <= bytes;
/**
 * The most UTF-8 bytes of one message, of the texts an answer hands back together, and of a call,
 * which may hold a whole script.
 */
const MESSAGE_BYTES = 128 * 1024;
/** Text an intent sends or writes in. */
const interfaceText = z.string().refine((value) => isWrittenText(value, MESSAGE_BYTES));
/** What the Agent printed for a command of the person's. */
const interfaceAnswer = z.string().refine((value) => isWrittenText(value, 16 * 1024));
/** An answer as the Agent's model wrote it, in Markdown. */
const interfaceWrittenAnswer = z.string().refine((value) => isWrittenText(value, 64 * 1024));
/** The person's own texts: those the prompt box or the queue holds, or that came out of them. */
const interfaceTexts = z
	.array(interfaceText)
	.max(16)
	.refine((texts) => texts.reduce((sum, text) => sum + encodedBytes(text), 0) <= MESSAGE_BYTES)
	.readonly();
const isInterfaceField = (value: string, most = 4096) =>
	trim(value).length > 0 && !/[\p{Cc}\uD800-\uDFFF]/u.test(value) && encodedBytes(value) <= most;
/** A question, label, name or row an intent names, as the Agent shows it. */
const interfaceField = z.string().refine((value) => isInterfaceField(value));
/** Words that may be missing. */
const interfaceWords = z.string().refine((value) => value === '' || isInterfaceField(value));
/** The rows a dialog shows its subject in, blank ones between them included. */
const interfaceRows = z.array(interfaceWords).max(128).readonly();
/** A call an intent names, which keeps the line breaks the Agent draws in it. */
const interfaceCall = z
	.string()
	.refine((value) => isInterfaceField(value.replaceAll('\n', ' '), MESSAGE_BYTES));
const interfaceOption = z.number().int().min(1).max(9);
const interfaceTrusted = interfaceRows.refine((rows) => rows.length > 0);
/** A key as the Agent names it in a hint, such as `k` or `shift+a`. */
const interfaceKey = z.string().regex(/^[!-~]{1,16}$/u);
const interfaceAbove = z.number().int().min(0).max(65_535);
const AgentInterfaceDialogKindSchema = z.enum([
	'command',
	'file-write',
	'file-edit',
	'file-access',
	'tool',
	'other',
]);
/**
 * What the Agent does without asking: what its own settings allow, file edits, edits and the
 * commands it takes for safe, which not every account has, or nothing but a plan.
 */
const AgentInterfaceModeSchema = z.enum(['default', 'accept-edits', 'auto', 'plan']);
/**
 * One intent of a person, with what they saw when they decided: the Server acts only while the
 * Agent still shows exactly that.
 */
const AgentInterfaceIntentSchema = z.discriminatedUnion('kind', [
	/**
	 * Sends the text as typing it and pressing Enter would. A draft in the prompt box makes room for
	 * it and comes back in `displacedTexts`.
	 */
	z.strictObject({ kind: z.literal('send'), text: interfaceText }).readonly(),
	/** Sends the waiting messages into the running turn at once. */
	z.strictObject({ kind: z.literal('send-now') }).readonly(),
	/** Takes the waiting messages back out of the queue; they come back in `displacedTexts`. */
	z.strictObject({ kind: z.literal('take-back') }).readonly(),
	/**
	 * Cancels the running turn. On a screen the Server cannot read it presses Esc once, where the
	 * Agent says there that Esc cancels.
	 */
	z.strictObject({ kind: z.literal('stop') }).readonly(),
	z.strictObject({ kind: z.literal('compact') }).readonly(),
	z
		.strictObject({
			kind: z.literal('answer'),
			question: interfaceField,
			option: interfaceOption,
			label: interfaceField,
		})
		.readonly(),
	/** Answers a question that takes several options with exactly the `chosen` ones. */
	z
		.strictObject({
			kind: z.literal('answer-many'),
			question: interfaceField,
			chosen: z
				.array(z.strictObject({ option: interfaceOption, label: interfaceField }).readonly())
				.min(1)
				.max(9)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({ kind: z.literal('write-in'), question: interfaceField, text: interfaceText })
		.readonly(),
	z.strictObject({ kind: z.literal('skip'), question: interfaceField }).readonly(),
	z
		.strictObject({
			kind: z.literal('choose'),
			dialog: AgentInterfaceDialogKindSchema,
			title: interfaceField,
			subject: interfaceRows,
			option: interfaceOption,
			label: interfaceField,
		})
		.readonly(),
	z
		.strictObject({ kind: z.literal('approve'), name: interfaceField, call: interfaceCall })
		.readonly(),
	z.strictObject({ kind: z.literal('deny'), name: interfaceField, call: interfaceCall }).readonly(),
	/** Opens the page of the sub-agent whose request the prompt box shows only in part. */
	z
		.strictObject({ kind: z.literal('open-request'), name: interfaceField, call: interfaceCall })
		.readonly(),
	z.strictObject({ kind: z.literal('mode'), mode: AgentInterfaceModeSchema }).readonly(),
	z.strictObject({ kind: z.literal('open-models') }).readonly(),
	/** `effort` is null for the one the list puts the model at. */
	z
		.strictObject({
			kind: z.literal('choose-model'),
			label: interfaceField,
			effort: interfaceField.nullable(),
		})
		.readonly(),
	z.strictObject({ kind: z.literal('close-models') }).readonly(),
	z.strictObject({ kind: z.literal('new-conversation') }).readonly(),
	z.strictObject({ kind: z.literal('open-conversations') }).readonly(),
	z
		.strictObject({ kind: z.literal('resume'), conversationId: AgentConversationIdSchema })
		.readonly(),
	/** Answers the trust prompt with the option of `label` while it still shows `subject`. */
	z
		.strictObject({ kind: z.literal('trust'), subject: interfaceTrusted, label: interfaceField })
		.readonly(),
	/**
	 * Runs the Agent's command of `name`, as its `commands` lookup lists it without the slash, with
	 * its `arguments` or none; the slash, the name, a space and the arguments fit a text's bounds.
	 */
	z
		.strictObject({
			kind: z.literal('command'),
			name: AgentCommandNameSchema,
			arguments: interfaceText.nullable(),
		})
		.refine(
			({ arguments: given, name }) =>
				encodedBytes(given === null ? `/${name}` : `/${name} ${given}`) <= MESSAGE_BYTES,
		)
		.readonly(),
	/**
	 * Puts the text in the Agent's prompt box in the place of what it holds, which comes back in
	 * `displacedTexts`, and sends nothing.
	 */
	z.strictObject({ kind: z.literal('draft'), text: interfaceText }).readonly(),
	/** Empties the Agent's prompt box, whatever it holds. */
	z.strictObject({ kind: z.literal('clear-input') }).readonly(),
	/**
	 * Leaves every page the Agent shows in its prompt box's place, each with the key it names for
	 * going back. On a screen the Server cannot read it presses Esc once, unless the Agent says there
	 * that Esc cancels its turn.
	 */
	z.strictObject({ kind: z.literal('close-page') }).readonly(),
	/**
	 * Presses a key of the open `page`, one of its actions: on the choice `row`, which the page's
	 * mark moves to first, or, where null, on the page itself. `enter` also presses the button `row`.
	 * `pgup` and `pgdown` show the rows before and after those it shows, and `back` closes what was
	 * opened last on it. While the page asks something only the keys of its `ask` go, with `row` the
	 * choice it asks about, or null where it asks about itself. `above` counts the choices and buttons
	 * with the same words above the row.
	 */
	z
		.strictObject({
			kind: z.literal('press-key'),
			page: interfaceWords,
			key: interfaceKey,
			row: z.strictObject({ text: interfaceField, above: interfaceAbove }).readonly().nullable(),
		})
		.readonly(),
	z
		.strictObject({ kind: z.literal('open-tab'), page: interfaceWords, tab: interfaceField })
		.readonly(),
	/**
	 * Puts `text` in the field of the open `page`, or in the `field` of its form, in the place of what
	 * that holds. `above` counts the fields of the same label above that one.
	 */
	z
		.strictObject({
			kind: z.literal('fill-field'),
			page: interfaceWords,
			field: z.strictObject({ text: interfaceField, above: interfaceAbove }).readonly().nullable(),
			text: interfaceWords,
		})
		.readonly(),
	/** Stops the background task that runs `command`, below `above` running ones that run the same. */
	z
		.strictObject({ kind: z.literal('stop-task'), command: interfaceText, above: interfaceAbove })
		.readonly(),
	/**
	 * Takes the conversation back to before a message of the person's, and leaves files as they are:
	 * `message` is its text or, where not `whole`, the beginning of it, `later` counts the messages
	 * after it, and `same` those of them with the same text. Its words are in the Agent's prompt box
	 * then, and what the box held comes back in `displacedTexts`.
	 */
	z
		.strictObject({
			kind: z.literal('go-back'),
			message: interfaceText,
			whole: z.boolean(),
			later: interfaceAbove,
			same: interfaceAbove,
		})
		.refine(({ later, same }) => same <= later)
		.readonly(),
	/**
	 * Gives the person's decisions on files the Agent wrote for them to review, which the Agent takes
	 * together. It asks no more about any other file that waits.
	 */
	z
		.strictObject({
			kind: z.literal('review'),
			decisions: z
				.array(z.strictObject({ name: interfaceField, approve: z.boolean() }).readonly())
				.min(1)
				.max(16)
				.refine((decisions) => new Set(decisions.map(({ name }) => name)).size === decisions.length)
				.readonly(),
		})
		.readonly(),
	/**
	 * Closes the side question the Agent shows above its prompt box, with the key it names for that,
	 * which cancels one it still answers.
	 */
	z.strictObject({ kind: z.literal('close-side-question') }).readonly(),
	/**
	 * The person's Ctrl+C at the Agent, which does with it what it does in its terminal: done once it
	 * went in. `again` where the person did nothing else in the conversation since their last one;
	 * otherwise the Server takes back first that the next one ends the Agent. Only where the handshake
	 * lists `agent-exit-hint`.
	 */
	z.strictObject({ kind: z.literal('control-c'), again: z.boolean() }).readonly(),
	/**
	 * Takes back that the next Ctrl+C ends the Agent, by a key that does nothing else there: done once
	 * it no longer does, and at once where it did not. Only where the handshake lists
	 * `agent-exit-hint`.
	 */
	z.strictObject({ kind: z.literal('disarm-exit') }).readonly(),
	/**
	 * Opens this Agent again in the terminal it exited in, once the shell there waits for a line: in
	 * its conversation of this ID, or, where null, in a new one.
	 */
	z
		.strictObject({
			kind: z.literal('reopen'),
			provider: AgentConversationProviderSchema,
			conversationId: AgentConversationIdSchema.nullable(),
		})
		.readonly(),
]);
const interfaceCount = z.number().int().min(0).max(255);
/** How an intent ended, never what the screen showed; `reason` is null exactly when it was confirmed. */
const AgentInterfaceResultSchema = z
	.strictObject({
		status: z.enum(['confirmed', 'refused', 'unknown']),
		reason: z
			.enum([
				'unknown-screen',
				'state-changed',
				'draft-present',
				'unsupported',
				'terminal-too-old',
				'person-typed',
				'agent-gone',
				'not-delivered',
				'no-effect',
				'busy',
				'turn-running',
				'unknown-command',
			])
			.nullable(),
	})
	.refine(({ status, reason }) => (status === 'confirmed') === (reason === null))
	.readonly();
/** One option as the Agent draws it: its number, unless none is drawn, and its label, as an intent names them. */
const AgentInterfaceChoiceSchema = z
	.strictObject({
		number: interfaceOption.nullable(),
		label: interfaceField,
		meaning: z
			.enum([
				'allow',
				'allow-in-conversation',
				'allow-always',
				'deny',
				'deny-in-conversation',
				'deny-always',
				'write-in',
				'trust',
				'exit',
			])
			.nullable(),
		writesSettings: z.boolean(),
		/** Whether it is checked, in a question that takes several options; null everywhere else. */
		checked: z.boolean().nullable(),
	})
	.readonly();
const interfaceChoices = z.array(AgentInterfaceChoiceSchema).min(1).max(9).readonly();
/** Options numbered from one in the order drawn, as a digit chooses them. */
const numbered = (options: readonly { readonly number: number | null }[]) =>
	options.every((option, index) => option.number === index + 1);
const unchecked = (options: readonly { readonly checked: boolean | null }[]) =>
	options.every((option) => option.checked === null);
const distinct = (values: readonly string[]) => new Set(values).size === values.length;
/** One model of the Agent's open list; `description` is null where none is drawn whole. */
const AgentInterfaceModelSchema = z
	.strictObject({
		label: interfaceField,
		description: interfaceField.nullable(),
		current: z.boolean(),
		marked: z.boolean(),
	})
	.readonly();
/**
 * The Agent's open list of models: those its terminal shows, whether there are `more`, and the
 * thinking efforts the marked one offers, `effort` being the one the list puts it at.
 */
const AgentInterfaceModelsSchema = z
	.strictObject({
		choices: z
			.array(AgentInterfaceModelSchema)
			.min(1)
			.max(64)
			.refine(
				(choices) =>
					distinct(choices.map((model) => model.label)) &&
					choices.filter((model) => model.marked).length === 1 &&
					choices.filter((model) => model.current).length <= 1,
			)
			.readonly(),
		more: z.boolean(),
		efforts: z.array(interfaceField).max(9).refine(distinct).readonly(),
		effort: interfaceField.nullable(),
		writesSettings: z.boolean(),
	})
	.refine(({ efforts, effort }) =>
		effort === null ? efforts.length === 0 : efforts.includes(effort),
	)
	.readonly();
/**
 * A question the person asked beside the conversation, which the Agent answers above its prompt box
 * and outside the conversation, whose later turns do not take it into account: as the Agent's own
 * record holds it, else as its screen draws it. The answer is that record's Markdown once the Agent
 * shows it, 64 KiB at most, and null while the Agent answers and wherever the record does not hold it
 * whole.
 */
const AgentInterfaceSideQuestionSchema = z
	.strictObject({
		question: interfaceText,
		state: z.enum(['answering', 'answered']),
		answer: interfaceWrittenAnswer.nullable(),
	})
	.refine(({ answer, state }) => state === 'answered' || answer === null)
	.readonly();
const AgentInterfaceSubagentSchema = z
	.strictObject({ name: interfaceField, tool: interfaceField, call: interfaceCall })
	.readonly();
/**
 * One row of a page: a line of text, which may be empty between two paragraphs, the title of the rows
 * under it, a choice the page's mark can stand on, more on the choice above it, or a button, which
 * `press-key` presses with `enter`, whatever the actions of the page say, and the mark stands on while
 * it has the focus. Only a choice has a value beside it, is on or off, or `nested`, offered by the
 * open one above it.
 */
const AgentInterfaceRowSchema = z
	.strictObject({
		kind: z.enum(['text', 'heading', 'choice', 'detail', 'button']),
		text: interfaceWords,
		value: interfaceField.nullable(),
		marked: z.boolean(),
		checked: z.boolean().nullable(),
		nested: z.boolean(),
	})
	.refine(
		(row) =>
			(row.kind === 'text' || row.text !== '') &&
			(row.kind === 'choice' ||
				(row.value === null &&
					(row.kind === 'button' || !row.marked) &&
					row.checked === null &&
					!row.nested)),
	)
	.readonly();
const interfaceNumber = z.number().int().min(0).max(4_294_967_295);
const interfaceRowNumber = interfaceNumber.min(1);
/** A page of the Agent's own, as far as its terminal shows it. */
const AgentInterfacePageSchema = z
	.strictObject({
		/** The title, which the intents that act on the page name; empty where it scrolled past it. */
		title: interfaceWords,
		note: interfaceField.nullable(),
		tabs: z
			.array(z.strictObject({ label: interfaceField, current: z.boolean() }).readonly())
			.max(16)
			.refine((tabs) => tabs.filter((tab) => tab.current).length <= 1)
			.readonly(),
		/** The field that searches the page or takes a value; `fillable` where `fill-field` fills it. */
		field: z
			.strictObject({
				text: interfaceWords,
				hint: interfaceField.nullable(),
				search: z.boolean(),
				fillable: z.boolean(),
			})
			.readonly()
			.nullable(),
		/**
		 * The fields of the page's form, which asks for several values at once, in the order drawn. One
		 * may hold more than its text where `cut`, and the page takes the form only once each
		 * `required` one holds something. A low terminal shows only some of them, and others once the
		 * page's mark goes on, as it does to a missing one when the page is to take the form.
		 */
		form: z
			.array(
				z
					.strictObject({
						label: interfaceField,
						about: interfaceField.nullable(),
						text: interfaceWords,
						cut: z.boolean(),
						required: z.boolean(),
					})
					.readonly(),
			)
			.max(64)
			.readonly(),
		rows: z
			.array(AgentInterfaceRowSchema)
			.max(512)
			.refine((rows) => rows.filter((row) => row.marked).length <= 1)
			.readonly(),
		/** Which part of all its rows the page shows, where it shows only a part. */
		window: z
			.strictObject({
				first: interfaceRowNumber,
				last: interfaceRowNumber,
				total: interfaceRowNumber,
			})
			.refine(({ first, last, total }) => first <= last && last <= total)
			.readonly()
			.nullable(),
		/** The keys the page names, on the marked choice or on the page, which `press-key` presses. */
		actions: z
			.array(
				z.strictObject({ key: interfaceKey, label: interfaceField, onRow: z.boolean() }).readonly(),
			)
			.max(16)
			.readonly(),
		/**
		 * What the page asks before it goes on: about the choice of these words, or, where null, about
		 * the page itself. `press-key` presses the keys that answer `yes` and `no`.
		 */
		ask: z
			.strictObject({
				question: interfaceField,
				about: interfaceField.nullable(),
				yes: interfaceKey,
				no: interfaceKey,
			})
			.readonly()
			.nullable(),
		/** `close-page` closes it; else it takes an answer, and only that leaves it. */
		closable: z.boolean(),
	})
	.readonly();
/** What the Agent's screen shows, read whole. */
const AgentInterfaceSurfaceSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('main'),
			busy: z.boolean(),
			/** The draft in the prompt box; its text is null where the box shows it only in part. */
			draft: z.strictObject({ text: interfaceText.nullable() }).readonly().nullable(),
			/**
			 * The waiting messages, each by the start of its first line, `cut` where it goes on, and the
			 * commands for the person's shell, which come first and are drawn without their `!`.
			 */
			queued: z
				.array(
					z
						.strictObject({ text: interfaceText, cut: z.boolean(), sending: z.boolean() })
						.readonly(),
				)
				.max(16)
				.readonly(),
			/** How many files the Agent wrote for the person to review and has no answer about. */
			reviews: interfaceAbove,
			subagent: AgentInterfaceSubagentSchema.nullable(),
			/** Null where the Agent's screen does not tell it, as a narrow one may not. */
			mode: AgentInterfaceModeSchema.nullable(),
			/** The model and its effort as drawn, or null where the Agent's screen does not tell it. */
			model: interfaceField.nullable(),
			/** The Agent's list of models while it is open, which then takes every key. */
			models: AgentInterfaceModelsSchema.nullable(),
			/**
			 * The side question the Agent shows above its prompt box, which still takes messages and
			 * the other intents beside it; absent while it shows none, which a page or the list of
			 * models hides.
			 */
			sideQuestion: AgentInterfaceSideQuestionSchema.optional(),
			/**
			 * How the Agent says above its prompt box that its last turn ended without finishing, which
			 * its own record may leave out: a person stopped it, or an error in the Agent's words, with
			 * the step it ended the turn at, as that record counts them. Absent where the turn finished
			 * and once the Agent shows something else there.
			 */
			ended: z
				.discriminatedUnion('kind', [
					z.strictObject({ kind: z.literal('interrupted') }).readonly(),
					z
						.strictObject({
							kind: z.literal('failed'),
							text: interfaceText,
							step: interfaceNumber.nullable(),
						})
						.readonly(),
				])
				.optional(),
			/**
			 * The Agent waits to ask its model again, whose service has failed `attempt` times and may
			 * `attempts` times; the seconds are null where the Agent's screen has no room for them.
			 */
			retry: z
				.strictObject({
					attempt: interfaceRowNumber,
					attempts: interfaceRowNumber,
					seconds: interfaceNumber.nullable(),
				})
				.refine(({ attempt, attempts }) => attempt <= attempts)
				.readonly()
				.optional(),
			/**
			 * What the Agent counts beside its prompt box as going on in the background: the sub-agents
			 * that work on their own or wait for the person, and the tasks, which are commands and
			 * repeating schedules. Absent where its screen does not tell that.
			 */
			atWork: z
				.strictObject({ subagents: interfaceAbove, tasks: interfaceAbove })
				.readonly()
				.optional(),
			/**
			 * The commands in sight that the person ran in their own shell from the prompt box, as a
			 * `send` whose text starts with `!` does, each without the `!`: `awaited` while it runs and
			 * what the person sends waits for its end, `running` while it runs beside the conversation.
			 * Once it has `ended` they carry what it printed, as far as the Agent shows that, and how many
			 * lines are left out before those (`hidden`). Absent where there are none.
			 */
			shells: z
				.array(
					z
						.strictObject({
							command: interfaceText,
							state: z.enum(['awaited', 'running', 'ended']),
							output: z.union([z.literal(''), interfaceAnswer]),
							hidden: interfaceNumber,
						})
						.refine(
							({ hidden, output, state }) => state === 'ended' || (hidden === 0 && output === ''),
						)
						.readonly(),
				)
				.max(16)
				.readonly()
				.optional(),
			/**
			 * The answer the Agent writes now, as far as it has come, 64 KiB at most, and its step, as the
			 * Agent's own record of the conversation counts them, which holds it once it is whole. It
			 * comes from the Agent's own files and not from its screen, and only while the same
			 * connection has a `conversation` stream of the Presentation open. Absent while it writes none.
			 */
			reply: z
				.strictObject({ step: interfaceNumber, text: interfaceWrittenAnswer })
				.readonly()
				.optional(),
			/**
			 * The tokens past which the Agent compacts a conversation with this model by itself. It comes
			 * from the Agent's own files, and is absent where they do not tell that.
			 */
			compactsAt: interfaceRowNumber.optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('dialog'),
			dialog: AgentInterfaceDialogKindSchema,
			title: interfaceField,
			subject: interfaceRows,
			/** What it shows of the subject, such as the lines a file edit changes. */
			detail: interfaceRows,
			/** Why the Agent asks, in its own words; absent where it does not say. */
			reason: interfaceText.optional(),
			question: interfaceField,
			options: interfaceChoices.refine(numbered).refine(unchecked),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('question'),
			index: interfaceCount.min(1),
			total: interfaceCount.min(1),
			question: interfaceField,
			/** It takes several of its options, as an `answer-many` names them. */
			multiple: z.boolean(),
			options: interfaceChoices.refine(numbered),
			skippable: z.boolean(),
			/**
			 * The open field for an answer of one's own, or null. Its text is empty where it holds
			 * nothing, and null where the field shows it only in part.
			 */
			writing: z
				.strictObject({ text: interfaceText.or(z.literal('')).nullable() })
				.readonly()
				.nullable(),
			/**
			 * The side question the Agent shows above its question, as on the main surface; an
			 * `answer` leaves it open, and a `skip` or a `write-in` closes it first.
			 */
			sideQuestion: AgentInterfaceSideQuestionSchema.optional(),
		})
		.refine(
			({ index, multiple, options, total }) => index <= total && (multiple || unchecked(options)),
		)
		.readonly(),
	/** The Agent asks whether to trust its folder, which a `trust` answers. */
	z
		.strictObject({
			kind: z.literal('trust'),
			subject: interfaceTrusted,
			options: interfaceChoices
				.refine(unchecked)
				.refine(
					(options) => numbered(options) || options.every((option) => option.number === null),
				),
		})
		.readonly(),
	/**
	 * A page the Agent shows in its prompt box's place, one of its own that a command opened or its
	 * list of earlier conversations. It takes every key until it closes, and any intent that needs the
	 * prompt box closes it first.
	 */
	z.strictObject({ kind: z.literal('page'), page: AgentInterfacePageSchema }).readonly(),
	/** A sub-agent's own page, with the request it waits on. */
	z
		.strictObject({
			kind: z.literal('subagent'),
			name: interfaceField.nullable(),
			request: AgentInterfaceSubagentSchema.nullable(),
		})
		.readonly(),
]);
/**
 * Where the first message of the Agent's start stands: `starting` until the Agent takes a message,
 * `waiting` while it first asks the person something, `typing` while its keys go in, then
 * `delivered`, `unsure` (its last key went in and its effect did not show) or `failed`, with a reason
 * exactly then. The text itself never comes back.
 */
const AgentInterfaceStartSchema = z
	.strictObject({
		kind: z.enum(['send', 'draft']),
		state: z.enum(['starting', 'waiting', 'typing', 'delivered', 'unsure', 'failed']),
		reason: z
			.enum([
				'not-found',
				'exited',
				'unsupported-shell',
				'prompt-unconfirmed',
				'terminal-too-old',
				'person-typed',
				'stopped',
				'draft-present',
				'state-changed',
				'not-delivered',
				'unsupported',
			])
			.nullable(),
		/**
		 * The rows of the terminal's screen in place of an Agent, only where the handshake lists
		 * `agent-drafts`: while `starting`, what stands there now, where the start's command runs
		 * without the Agent, once that stood still or the command has run for long; after a start
		 * that went back to its draft because the Agent never ran (`not-found`) or stopped
		 * (`exited`), what the Server last read there.
		 */
		rows: z
			.array(
				z
					.string()
					.refine((row) => !/\p{Cc}/u.test(row) && new TextEncoder().encode(row).length <= 1024),
			)
			.min(1)
			.max(100)
			.readonly()
			.optional(),
		/** What the Agent printed for a delivered message that was a command and opened nothing. */
		answer: interfaceAnswer.optional(),
	})
	.refine(({ reason, state }) => (state === 'failed') === (reason !== null))
	.refine(
		({ answer, kind, state }) => answer === undefined || (kind === 'send' && state === 'delivered'),
	)
	.refine(
		({ reason, rows, state }) =>
			rows === undefined ||
			state === 'starting' ||
			(state === 'failed' && (reason === 'exited' || reason === 'not-found')),
	)
	.readonly();
/** A terminal's size, in cells. */
const AgentInterfaceSizeSchema = z
	.strictObject({
		columns: z.number().int().min(1).max(65_535),
		rows: z.number().int().min(1).max(65_535),
	})
	.readonly();
/** One of the sixteen colors of the terminal's own theme by its index, or a color of its own. */
const AgentScreenColorSchema = z.union([
	z.number().int().min(0).max(15),
	z.string().regex(/^#[0-9a-f]{6}$/u),
]);
/** Characters of a row that are drawn alike; a color that is absent is the terminal's own. */
const AgentScreenStretchSchema = z
	.strictObject({
		text: z.string().refine((text) => text !== '' && !/[\p{Cc}\uD800-\uDFFF]/u.test(text)),
		foreground: AgentScreenColorSchema.optional(),
		background: AgentScreenColorSchema.optional(),
		bold: z.boolean().optional(),
		dim: z.boolean().optional(),
		italic: z.boolean().optional(),
		underline: z.boolean().optional(),
		/** The text has the color of the ground, and the ground that of the text. */
		inverse: z.boolean().optional(),
	})
	.readonly();
/** Rows as the terminal draws them, each of its stretches, none where it is blank. */
const agentScreenRows = (least: number, most: number) =>
	z
		.array(z.array(AgentScreenStretchSchema).readonly())
		.min(least)
		.max(most)
		.refine((rows) => {
			const stretches = rows.flat();
			return (
				stretches.length <= 1024 &&
				stretches.reduce((sum, { text }) => sum + encodedBytes(text), 0) <= 64 * 1024
			);
		})
		.readonly();
/**
 * What the Server reads of an Agent's interface: a surface; `unknown`, where the terminal itself
 * takes over; `pending` while no fresh reading is at hand; or why there is none. The rows of a
 * screen come only where the handshake lists `agent-screen-rows`, and `exitArmed`, true while the
 * next Ctrl+C ends the Agent, only where it lists `agent-exit-hint`.
 */
const AgentInterfaceSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('read'),
			surface: AgentInterfaceSurfaceSchema,
			/** The status line the person has the Agent draw at the foot of its screen, if any. */
			statusLine: agentScreenRows(1, 24).optional(),
			exitArmed: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('unknown'),
			request: z.boolean(),
			/** The rows the terminal shows, the last ones where it has more. */
			screen: agentScreenRows(0, 200).optional(),
			/** The Agent's release, where the Server knows it. */
			version: z
				.string()
				.regex(/^[0-9A-Za-z.+-]{1,64}$/u)
				.optional(),
			exitArmed: z.boolean().optional(),
		})
		.readonly(),
	z.strictObject({ kind: z.literal('pending') }).readonly(),
	z
		.strictObject({ kind: z.literal('absent'), reason: z.enum(['no-agent', 'unsupported-agent']) })
		.readonly(),
]);
const PanelAgentActionSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('titles'),
			bindings: z
				.array(TerminalAgentBindingSchema)
				.max(4)
				.refine((rows) => new Set(rows.map((r) => r.presentationId)).size === rows.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('presentation-titles'),
			presentationIds: z
				.array(TerminalPresentationIdSchema)
				.max(64)
				.refine((ids) => new Set(ids).size === ids.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('read-presentations'),
			presentationIds: z
				.array(TerminalPresentationIdSchema)
				.max(4)
				.refine((ids) => new Set(ids).size === ids.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('explain'),
			binding: TerminalAgentBindingSchema,
			inputArea: z.boolean().optional(),
		})
		.readonly(),
	z
		.strictObject({ kind: z.literal('identify'), presentationId: TerminalPresentationIdSchema })
		.readonly(),
	z
		.strictObject({
			kind: z.literal('states'),
			presentationIds: z
				.array(TerminalPresentationIdSchema)
				.max(64)
				.refine((ids) => new Set(ids).size === ids.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('observe'),
			binding: TerminalAgentBindingSchema,
			afterSequence: WorkbenchRevisionSchema.nullable(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('read'),
			panelIds: z
				.array(WorkbenchPanelIdSchema)
				.max(4)
				.refine((ids) => new Set(ids).size === ids.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('report-presentation'),
			panelId: WorkbenchPanelIdSchema,
			presentationId: TerminalPresentationIdSchema,
			expectedBinding: WorkbenchPresentationBindingSchema,
			report: PanelAgentReportSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('report'),
			panelId: WorkbenchPanelIdSchema,
			expectedBinding: WorkbenchPresentationBindingSchema,
			report: PanelAgentReportSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('confirmations'),
			presentationIds: z
				.array(TerminalPresentationIdSchema)
				.max(64)
				.refine((ids) => new Set(ids).size === ids.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('quota-resumes'),
			presentationIds: z
				.array(TerminalPresentationIdSchema)
				.max(64)
				.refine((ids) => new Set(ids).size === ids.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('quota-resume-choose'),
			presentationId: TerminalPresentationIdSchema,
			expectedBinding: WorkbenchPresentationBindingSchema,
			notice: quotaResumeNumber,
			resume: z.boolean(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('confirmation-choose'),
			presentationId: TerminalPresentationIdSchema,
			expectedBinding: WorkbenchPresentationBindingSchema,
			choice: AgentConfirmationChoiceSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('confirmation-decline'),
			presentationId: TerminalPresentationIdSchema,
			expectedBinding: WorkbenchPresentationBindingSchema,
		})
		.readonly(),
	/** Marks the finished turn in the Presentation's terminal as seen, as typed input there does. */
	z
		.strictObject({
			kind: z.literal('completion-acknowledge'),
			presentationId: TerminalPresentationIdSchema,
			expectedBinding: WorkbenchPresentationBindingSchema,
		})
		.readonly(),
	/**
	 * The record the Agent in the Presentation's terminal writes now, or with `subagentId` that of
	 * a subagent its conversation started, read only while it is shown.
	 */
	z
		.strictObject({
			kind: z.literal('conversation'),
			presentationId: TerminalPresentationIdSchema,
			/**
			 * The conversation this Client last knew the terminal's Agent to be in, which a stream that has
			 * named none yet names while no Agent runs there.
			 */
			last: AgentConversationNameSchema.optional(),
			subagentId: AgentConversationIdSchema.optional(),
		})
		.readonly(),
	/** Carries out one intent on the interface of the Agent in the Presentation's terminal. */
	z
		.strictObject({
			kind: z.literal('interface-act'),
			presentationId: TerminalPresentationIdSchema,
			expectedBinding: WorkbenchPresentationBindingSchema,
			intent: AgentInterfaceIntentSchema,
			/**
			 * The texts this Client holds itself and knows the prompt box or the queue to hold, by which
			 * one shown only in part is told.
			 */
			knownTexts: interfaceTexts.optional(),
		})
		.readonly(),
	/** The interface the Agent in the Presentation's terminal shows, read only while it is shown. */
	z
		.strictObject({ kind: z.literal('interface'), presentationId: TerminalPresentationIdSchema })
		.readonly(),
	/** Records that the Agent in the starter's terminal started the one in the Presentation's. */
	z
		.strictObject({
			kind: z.literal('started-by'),
			presentationId: TerminalPresentationIdSchema,
			expectedBinding: WorkbenchPresentationBindingSchema,
			starterPresentationId: TerminalPresentationIdSchema,
		})
		.refine(startsAnother)
		.readonly(),
	/** An Agent's last answer, for the Agent in the starter's terminal that started it. */
	z
		.strictObject({
			kind: z.literal('last-answer'),
			presentationId: TerminalPresentationIdSchema,
			starterPresentationId: TerminalPresentationIdSchema,
		})
		.refine(startsAnother)
		.readonly(),
	/** Whether a message has just come to the Agent there while it worked, for a wait it runs. */
	z
		.strictObject({
			kind: z.literal('message-arrived'),
			presentationId: TerminalPresentationIdSchema,
		})
		.readonly(),
	/** The folder of each Presentation's terminal, as the Server knows it. */
	z
		.strictObject({
			kind: z.literal('directories'),
			presentationIds: z
				.array(TerminalPresentationIdSchema)
				.max(64)
				.refine((ids) => new Set(ids).size === ids.length)
				.readonly(),
		})
		.readonly(),
	/**
	 * Starts the provider's Agent in the Presentation's terminal, which already runs: the Server
	 * types the start, with the person's launch settings, once at an idle prompt of its shell and
	 * never into a running program. Sent only to a Server that lists `agent-typed-start`.
	 */
	z
		.strictObject({
			kind: z.literal('typed-start'),
			presentationId: TerminalPresentationIdSchema,
			expectedBinding: WorkbenchPresentationBindingSchema,
			providerId: WorkbenchAgentStartProviderSchema,
		})
		.readonly(),
]);
/** Server-owned completion acknowledgement, independent of provider status and Client unread state. */
const AgentCompletionSchema = z.enum(['none', 'awaiting-input', 'acknowledged']);

export const PanelAgentViewSchema = z
	.strictObject({
		agent: normalizedLabel.nullable(),
		state: PanelAgentStateSchema,
		completion: AgentCompletionSchema.optional(),
		authoritySource: z.string().nullable(),
		message: z.string().nullable(),
	})
	.refine(
		(view) =>
			(view.authoritySource === null || view.agent !== null) &&
			(view.message === null || view.authoritySource !== null),
	)
	.readonly();
const PanelAgentRowSchema = z
	.strictObject({
		panelId: WorkbenchPanelIdSchema,
		binding: WorkbenchPresentationBindingSchema.nullable(),
		report: PanelAgentViewSchema.nullable(),
	})
	.refine((row) => (row.binding === null) === (row.report === null))
	.readonly();
const PanelAgentFailureSchema = z.enum([
	'denied',
	'unavailable',
	'session-mismatch',
	'invalid-request',
	'not-found',
	'unbound',
	'binding-changed',
	'source-limit',
	'history-limit',
	'resource-limit',
	'revision-exhausted',
	'clock-overflow',
	'result-too-large',
]);
const semanticChange = z
	.strictObject({
		sequence: WorkbenchRevisionSchema.refine((s) => s !== '0'),
		agent: normalizedLabel.nullable(),
		state: PanelAgentStateSchema,
	})
	.readonly();
const semanticObservation = z
	.strictObject({
		binding: TerminalAgentBindingSchema,
		sequence: WorkbenchRevisionSchema,
		changes: z.array(semanticChange).max(128).readonly(),
		view: PanelAgentViewSchema,
	})
	.refine((o) => {
		const last = o.changes.at(-1);
		return (
			o.changes.every(
				(c, i) => i === 0 || BigInt(o.changes[i - 1]?.sequence ?? '0') + 1n === BigInt(c.sequence),
			) &&
			(last === undefined ||
				(last.sequence === o.sequence &&
					last.agent === o.view.agent &&
					last.state === o.view.state))
		);
	})
	.readonly();
const scalarBound = (maximum: number) => z.string().refine((s) => Array.from(s).length <= maximum);
const detectionRule = z
	.strictObject({
		id: scalarBound(128).refine((s) => trim(s).length > 0),
		priority: z.int().min(-2147483648).max(2147483647),
		region: label.refine((s) => new TextEncoder().encode(s).byteLength <= 128),
		state: PanelAgentStateSchema,
	})
	.readonly();
const detectionEvidence = z
	.strictObject({
		contains: z.array(scalarBound(512)).readonly(),
		regex: z.array(scalarBound(512)).readonly(),
		lineRegex: z.array(scalarBound(512)).readonly(),
		allCount: z.int().min(0).max(512),
		anyCount: z.int().min(0).max(512),
		notCount: z.int().min(0).max(512),
		regionBytes: z.int().min(0).max(65536),
		regionPreview: scalarBound(243),
	})
	.refine((e) => e.contains.length + e.regex.length + e.lineRegex.length <= 32)
	.readonly();
const sameRule = (
	a: z.infer<typeof detectionRule> | null,
	b: z.infer<typeof detectionRule> | null,
) =>
	a === null || b === null
		? a === b
		: a.id === b.id && a.priority === b.priority && a.region === b.region && a.state === b.state;
const manifestSource = z.enum(['bundled', 'local-override', 'remote-cache']);
export const AgentDetectionManifestSchema = z
	.strictObject({
		source: manifestSource,
		path: z
			.string()
			.refine(
				(s) =>
					s.length > 0 && new TextEncoder().encode(s).byteLength <= 32768 && !/\p{Cc}/u.test(s),
			)
			.nullable(),
		cachedRemoteVersion: z
			.string()
			.max(128)
			.refine(
				(s) =>
					/^[0-9]+(?:\.[0-9]+)*$/u.test(s) &&
					s.split('.').every((part) => BigInt(part) <= 18446744073709551615n),
			)
			.nullable(),
		localOverrideShadowingRemote: z.boolean(),
		warnings: z
			.array(
				z
					.strictObject({
						source: z.enum(['local-override', 'remote-cache']),
						kind: z.enum([
							'unreadable',
							'not-regular',
							'too-large',
							'invalid-utf8',
							'invalid-manifest',
							'invalid-version',
							'older-than-bundled',
						]),
					})
					.readonly(),
			)
			.max(2)
			.readonly(),
	})
	.refine(
		(m) =>
			(m.source === 'bundled' ? m.path === null : m.path !== null) &&
			(m.source !== 'remote-cache' || m.cachedRemoteVersion !== null) &&
			(!m.localOverrideShadowingRemote || m.cachedRemoteVersion !== null) &&
			new Set(m.warnings.map((w) => w.source)).size === m.warnings.length,
	)
	.readonly();
const screenExplanation = z
	.strictObject({
		agent: z.enum([
			'pi',
			'claude',
			'codex',
			'gemini',
			'cursor',
			'devin',
			'agy',
			'cline',
			'omp',
			'mastracode',
			'opencode',
			'copilot',
			'kimi',
			'kiro',
			'droid',
			'amp',
			'grok',
			'hermes',
			'kilo',
			'qodercli',
			'qwen',
			'letta',
			'maki',
			'muse',
			'atomcode',
			'codebuddy',
			'command-code',
			'deveco',
			'mimo',
			'reasonix',
			'snow',
			'minimax-code',
			'mothx',
			'jcode',
			'openclaw',
			'prime-agent',
			'doubao',
		]),
		state: PanelAgentStateSchema,
		manifestSource: z.string().nullable(),
		manifest: AgentDetectionManifestSchema.optional(),
		manifestVersion: scalarBound(128).nullable(),
		matchedRule: detectionRule.nullable(),
		visibleIdle: z.boolean(),
		visibleBlocker: z.boolean(),
		visibleWorking: z.boolean(),
		skipStateUpdate: z.boolean(),
		skippedUpdateReason: z.string().nullable(),
		fallbackReason: z.string().nullable(),
		evaluatedRules: z
			.array(
				z
					.strictObject({ rule: detectionRule, matched: z.boolean(), evidence: detectionEvidence })
					.readonly(),
			)
			.max(128)
			.readonly(),
	})
	.refine((e) => {
		const noFlags = !e.visibleIdle && !e.visibleBlocker && !e.visibleWorking;
		let winner: z.infer<typeof detectionRule> | null = null;
		for (const evaluated of e.evaluatedRules) {
			if (evaluated.matched && (winner === null || evaluated.rule.priority > winner.priority))
				winner = evaluated.rule;
		}
		if (
			!(
				(e.manifest !== undefined &&
					e.manifestSource === e.manifest.source &&
					(e.manifest.source !== 'remote-cache' ||
						e.manifestVersion === e.manifest.cachedRemoteVersion)) ||
				(e.manifest === undefined && e.manifestSource === 'bundled') ||
				(e.manifest === undefined &&
					e.manifestSource === null &&
					e.manifestVersion === null &&
					e.evaluatedRules.length === 0)
			) ||
			!sameRule(e.matchedRule, winner) ||
			e.state !== (winner?.state ?? 'unknown') ||
			(e.visibleIdle && e.state !== 'idle') ||
			(e.visibleBlocker && e.state !== 'blocked') ||
			(e.visibleWorking && e.state !== 'working')
		)
			return false;
		if (winner === null)
			return (
				e.fallbackReason === 'no-matching-state-evidence' &&
				noFlags &&
				!e.skipStateUpdate &&
				e.skippedUpdateReason === null
			);
		return (
			e.fallbackReason === null &&
			(e.skipStateUpdate
				? e.state === 'unknown' && noFlags && e.skippedUpdateReason === `matched-rule:${winner.id}`
				: e.skippedUpdateReason === null)
		);
	})
	.readonly();
const processAnchor = z
	.strictObject({
		pid: z.number().int().min(0).max(4_294_967_295),
		providerId: z.string().regex(/^[0-9A-Za-z._:-]{1,128}$/u),
	})
	.readonly();
const processIdentity = z.discriminatedUnion('result', [
	z
		.strictObject({
			result: z.literal('agent'),
			providerId: z.string().regex(/^[0-9A-Za-z._:-]{1,128}$/u),
			grade: z.enum(['confirmed', 'recognized']),
		})
		.readonly(),
	z.strictObject({ result: z.literal('none') }).readonly(),
	z
		.strictObject({
			result: z.literal('unknown'),
			reason: z.enum([
				'settling',
				'sample-failed',
				'sample-limit',
				'command-line-unreadable',
				'ambiguous-candidates',
				'unclassified-arguments',
				'unverified-provenance',
				'detached-console',
			]),
		})
		.readonly(),
	z
		.strictObject({
			result: z.literal('unsupported'),
			reason: z.enum(['platform', 'remote-execution']),
		})
		.readonly(),
]);
const terminalExplanation = z
	.strictObject({
		binding: TerminalAgentBindingSchema,
		identity: processIdentity,
		view: PanelAgentViewSchema,
		explanation: screenExplanation,
		sample: z
			.strictObject({
				frameSequence: WorkbenchRevisionSchema.refine((s) => s !== '0'),
				frameGeneration: WorkbenchRevisionSchema.refine((s) => s !== '0'),
				frameRevision: WorkbenchRevisionSchema,
				rootPid: z.int().min(1).max(4294967295),
				agentPid: z.int().min(1).max(4294967295).nullable(),
			})
			.readonly(),
		inputRow: z.int().min(0).max(65535).optional(),
	})
	.readonly();
const PresentationAgentRowSchema = z
	.strictObject({
		presentationId: TerminalPresentationIdSchema,
		panel: PanelAgentRowSchema,
	})
	.readonly();
const terminalTitleRow = z
	.strictObject({
		binding: TerminalAgentBindingSchema,
		observation: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('unavailable') }).readonly(),
			z
				.strictObject({
					kind: z.literal('observed'),
					revision: WorkbenchRevisionSchema.refine((v) => v !== '0'),
					title: z
						.string()
						.refine(
							(v) => !/[\uD800-\uDFFF]/u.test(v) && new TextEncoder().encode(v).length <= 64 * 1024,
						)
						.nullable(),
				})
				.readonly(),
		]),
	})
	.readonly();
/** A Server-published title: stripped, free of control characters, at most 1 KiB of UTF-8. */
const publishedTitle = z
	.string()
	.refine(
		(v) =>
			v.length > 0 &&
			!/[\p{Cc}\uD800-\uDFFF]/u.test(v) &&
			new TextEncoder().encode(v).length <= 1024,
	);
const presentationTitleRow = z
	.strictObject({
		presentationId: TerminalPresentationIdSchema,
		binding: WorkbenchPresentationBindingSchema.nullable(),
		title: z.discriminatedUnion('kind', [
			z.strictObject({ kind: z.literal('unavailable') }).readonly(),
			z.strictObject({ kind: z.literal('observed'), title: publishedTitle.nullable() }).readonly(),
		]),
	})
	.refine((row) => row.binding !== null || row.title.kind === 'unavailable')
	.readonly();
const PanelAgentOutcomeSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('presentation-titles'),
			presentations: z
				.array(presentationTitleRow)
				.max(64)
				.refine((rows) => new Set(rows.map((r) => r.presentationId)).size === rows.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('titles'),
			workbenchRevision: WorkbenchRevisionSchema,
			presentations: z
				.array(terminalTitleRow)
				.max(4)
				.refine((rows) => new Set(rows.map((r) => r.binding.presentationId)).size === rows.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('presentations-read'),
			workbenchRevision: WorkbenchRevisionSchema,
			reportRevision: WorkbenchRevisionSchema,
			presentations: z
				.array(PresentationAgentRowSchema)
				.max(4)
				.refine((rows) => new Set(rows.map((r) => r.presentationId)).size === rows.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('explained'),
			workbenchRevision: WorkbenchRevisionSchema,
			reportRevision: WorkbenchRevisionSchema,
			explanation: terminalExplanation,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('identified'),
			workbenchRevision: WorkbenchRevisionSchema,
			binding: TerminalAgentBindingSchema,
			identity: processIdentity,
			anchor: z.union([z.null(), processAnchor]),
		})
		.refine(
			({ identity, anchor }) =>
				identity.result !== 'agent' || anchor?.providerId === identity.providerId,
		)
		.readonly(),
	z
		.strictObject({
			kind: z.literal('states'),
			workbenchRevision: WorkbenchRevisionSchema,
			reportRevision: WorkbenchRevisionSchema,
			presentations: z
				.array(
					z
						.strictObject({
							presentationId: TerminalPresentationIdSchema,
							snapshot: z
								.strictObject({
									binding: TerminalAgentBindingSchema,
									sequence: WorkbenchRevisionSchema,
									agent: normalizedLabel.nullable(),
									state: PanelAgentStateSchema,
									completion: AgentCompletionSchema.optional(),
									// When the Agent began to show its display state, in Unix milliseconds by the
									// Server's clock; a Server sends it only under `agent-state-since`.
									displayStateSince: z
										.number()
										.int()
										.min(1)
										.max(Number.MAX_SAFE_INTEGER)
										.optional(),
								})
								.readonly()
								.nullable(),
						})
						.refine(
							(row) =>
								row.snapshot === null || row.snapshot.binding.presentationId === row.presentationId,
						)
						.readonly(),
				)
				.max(64)
				.refine((rows) => new Set(rows.map((r) => r.presentationId)).size === rows.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('observed'),
			workbenchRevision: WorkbenchRevisionSchema,
			reportRevision: WorkbenchRevisionSchema,
			observation: semanticObservation,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('read'),
			workbenchRevision: WorkbenchRevisionSchema,
			reportRevision: WorkbenchRevisionSchema,
			panels: z
				.array(PanelAgentRowSchema)
				.max(4)
				.refine((panels) => new Set(panels.map((p) => p.panelId)).size === panels.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('presentation-reported'),
			workbenchRevision: WorkbenchRevisionSchema,
			reportRevision: WorkbenchRevisionSchema,
			panelId: WorkbenchPanelIdSchema,
			presentationId: TerminalPresentationIdSchema,
			binding: WorkbenchPresentationBindingSchema,
			disposition: PanelAgentDispositionSchema,
			changed: z.boolean(),
			view: PanelAgentViewSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('reported'),
			workbenchRevision: WorkbenchRevisionSchema,
			reportRevision: WorkbenchRevisionSchema,
			panelId: WorkbenchPanelIdSchema,
			binding: WorkbenchPresentationBindingSchema,
			disposition: PanelAgentDispositionSchema,
			changed: z.boolean(),
			view: PanelAgentViewSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('confirmations'),
			presentations: z
				.array(PresentationConfirmationRowSchema)
				.max(64)
				.refine((rows) => new Set(rows.map((row) => row.presentationId)).size === rows.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('quota-resumes'),
			presentations: z
				.array(PresentationQuotaResumeRowSchema)
				.max(64)
				.refine((rows) => new Set(rows.map((row) => row.presentationId)).size === rows.length)
				.readonly(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('quota-resume-chosen'),
			presentation: PresentationQuotaResumeRowSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('confirmation-chosen'),
			presentation: PresentationConfirmationRowSchema,
		})
		.readonly(),
	/** `changed` is false when no completion awaited input in that terminal. */
	z
		.strictObject({
			kind: z.literal('completion-acknowledged'),
			presentationId: TerminalPresentationIdSchema,
			binding: WorkbenchPresentationBindingSchema,
			changed: z.boolean(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('conversation'),
			presentationId: TerminalPresentationIdSchema,
			conversation: AgentConversationSchema,
		})
		.readonly(),
	/** How an intent on the Presentation's Agent ended. */
	z
		.strictObject({
			kind: z.literal('interface-acted'),
			presentationId: TerminalPresentationIdSchema,
			binding: WorkbenchPresentationBindingSchema,
			result: AgentInterfaceResultSchema,
			/**
			 * The person's own texts the intent took out of the prompt box or the queue, whatever its
			 * result. One the request names among its `knownTexts` comes back as it stands there.
			 */
			displacedTexts: interfaceTexts,
			/** What the Agent printed for a command that opened nothing. */
			answer: interfaceAnswer.nullable(),
		})
		.readonly(),
	/** The interface the Presentation's Agent shows; `binding` is null only while it has no terminal. */
	z
		.strictObject({
			kind: z.literal('interface'),
			presentationId: TerminalPresentationIdSchema,
			binding: WorkbenchPresentationBindingSchema.nullable(),
			interface: AgentInterfaceSchema,
			/** The size of the terminal whose screen was read, or null where none was. */
			size: AgentInterfaceSizeSchema.nullable().optional(),
			/**
			 * The first message of the Agent's start in that terminal, or null while it holds none; only
			 * where the handshake lists `agent-start-message`.
			 */
			start: AgentInterfaceStartSchema.nullable().optional(),
		})
		.refine(({ binding, interface: read, size }) =>
			read.kind === 'read' || read.kind === 'unknown' ? binding !== null : (size ?? null) === null,
		)
		.readonly(),
	z
		.strictObject({
			kind: z.literal('start-recorded'),
			presentationId: TerminalPresentationIdSchema,
			binding: WorkbenchPresentationBindingSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('last-answer'),
			presentationId: TerminalPresentationIdSchema,
			answer: AgentLastAnswerSchema,
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('message-arrived'),
			presentationId: TerminalPresentationIdSchema,
			arrived: z.boolean(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('directories'),
			presentations: z
				.array(
					z
						.strictObject({
							presentationId: TerminalPresentationIdSchema,
							directory: WorkbenchDirectoryPathSchema.nullable(),
						})
						.readonly(),
				)
				.max(64)
				.refine((rows) => new Set(rows.map((row) => row.presentationId)).size === rows.length)
				.readonly(),
		})
		.readonly(),
	/**
	 * The Server took the typed start and typed nothing yet: a start that does not happen follows as
	 * the Presentation's `agentStartFailure`.
	 */
	z
		.strictObject({
			kind: z.literal('typed-start-accepted'),
			presentationId: TerminalPresentationIdSchema,
			binding: WorkbenchPresentationBindingSchema,
		})
		.readonly(),
	z.strictObject({ kind: z.literal('failed'), reason: PanelAgentFailureSchema }).readonly(),
]);
export const PanelAgentRequestSchema = z
	.strictObject({
		kind: z.literal('workbench.panel-agent'),
		protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
		requestId: WorkbenchRequestIdSchema,
		sessionId: SessionIdSchema,
		action: PanelAgentActionSchema,
	})
	.readonly();
export const PanelAgentResultSchema = z
	.strictObject({
		kind: z.literal('workbench.panel-agent.result'),
		protocolVersion: z.literal(WORKBENCH_PROTOCOL_VERSION),
		requestId: WorkbenchRequestIdSchema,
		sessionId: SessionIdSchema,
		outcome: PanelAgentOutcomeSchema,
	})
	.readonly();
