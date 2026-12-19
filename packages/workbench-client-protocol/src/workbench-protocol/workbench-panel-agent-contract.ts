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
const conversationPath = z
	.string()
	.refine(
		(v) => v.length > 0 && !v.includes('\u0000') && new TextEncoder().encode(v).length <= 4096,
	);
/**
 * The record the Agent in a Presentation's terminal writes now, on the terminal's machine, or why
 * there is none; `directory` holds the record's parts, such as a subagent's own record.
 */
/** An Agent's own identity of a conversation. */
const AgentConversationIdSchema = z.string().regex(/^[0-9A-Za-z_-]{1,128}$/u);
/** A command's name without its slash, as the Agent's `commands` lookup lists it. */
export const AgentCommandNameSchema = z.string().regex(/^[A-Za-z0-9][A-Za-z0-9_:.-]{0,63}$/u);
const AgentConversationSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('located'),
			provider: z.enum(['claude-code', 'codex', 'antigravity']),
			conversationId: AgentConversationIdSchema,
			record: conversationPath,
			directory: conversationPath.nullable(),
			/** Unix milliseconds by the clock of the terminal's machine, or null when it cannot be told. */
			agentStartedAt: z.number().int().min(1).max(Number.MAX_SAFE_INTEGER).nullable(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('absent'),
			reason: z.enum([
				'no-agent',
				'unsupported-agent',
				'not-started',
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
/** Text an intent sends or writes in, 6 KiB at most. */
const interfaceText = z.string().refine((value) => isWrittenText(value, 6 * 1024));
const isInterfaceField = (value: string) =>
	trim(value).length > 0 && !/[\p{Cc}\uD800-\uDFFF]/u.test(value) && encodedBytes(value) <= 512;
/** A question, label, name or subject row an intent names, as the Agent shows it. */
const interfaceField = z.string().refine(isInterfaceField);
/** A call an intent names, which keeps the line breaks the Agent draws in it. */
const interfaceCall = z.string().refine((value) => isInterfaceField(value.replaceAll('\n', ' ')));
const interfaceOption = z.number().int().min(1).max(9);
const interfaceSubject = z.array(interfaceField).min(1).max(8).readonly();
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
	z.strictObject({ kind: z.literal('send'), text: interfaceText }).readonly(),
	z.strictObject({ kind: z.literal('send-now'), text: interfaceText }).readonly(),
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
	z
		.strictObject({ kind: z.literal('write-in'), question: interfaceField, text: interfaceText })
		.readonly(),
	z.strictObject({ kind: z.literal('skip'), question: interfaceField }).readonly(),
	z
		.strictObject({
			kind: z.literal('choose'),
			dialog: z.enum(['command', 'file-write']),
			subject: z.array(interfaceField).min(1).max(8).readonly(),
			option: interfaceOption,
			label: interfaceField,
		})
		.readonly(),
	z
		.strictObject({ kind: z.literal('approve'), name: interfaceField, call: interfaceCall })
		.readonly(),
	z.strictObject({ kind: z.literal('deny'), name: interfaceField, call: interfaceCall }).readonly(),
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
		.strictObject({ kind: z.literal('trust'), subject: interfaceSubject, label: interfaceField })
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
				encodedBytes(given === null ? `/${name}` : `/${name} ${given}`) <= 6 * 1024,
		)
		.readonly(),
	/**
	 * Clears the draft `text` from the Agent's prompt box, as a refusal's `draftText` named it,
	 * while the box still holds exactly that, and nothing else; only where the handshake lists
	 * `agent-clear-input`.
	 */
	z.strictObject({ kind: z.literal('clear-input'), text: interfaceText }).readonly(),
	/**
	 * Leaves the page the Agent shows in its prompt box's place, a sub-agent's page, one of its own
	 * pages or its list of earlier conversations, with the key the page names for going back; only
	 * where the handshake lists `agent-close-page`.
	 */
	z.strictObject({ kind: z.literal('close-page') }).readonly(),
	/**
	 * Closes the side question the Agent shows above its prompt box, with the key it names for that,
	 * which cancels one it still answers; only where the handshake lists `agent-side-question`.
	 */
	z.strictObject({ kind: z.literal('close-side-question') }).readonly(),
]);
const interfaceCount = z.number().int().min(0).max(255);
/** How far an intent got, never what the screen showed; `reason` is null exactly when it was confirmed. */
const AgentInterfaceResultSchema = z
	.strictObject({
		status: z.enum(['confirmed', 'refused', 'unknown']),
		step: interfaceCount.min(1),
		steps: interfaceCount.min(1),
		typed: interfaceCount,
		reason: z
			.enum([
				'unknown-screen',
				'state-changed',
				'draft-present',
				'unsupported',
				'person-typed',
				'agent-gone',
				'not-delivered',
				'no-effect',
				'busy',
				'turn-running',
			])
			.nullable(),
	})
	.refine(({ status, step, steps, typed, reason }) => {
		if (step > steps) {
			return false;
		}
		switch (status) {
			case 'confirmed':
				return reason === null && step === steps && typed === steps;
			case 'refused':
				return reason !== null && typed < steps && (typed === step || typed + 1 === step);
			case 'unknown':
				return reason !== null && step === steps && typed === steps;
		}
	})
	.readonly();
/** One option as the Agent draws it: its number, unless none is drawn, and its label, as an intent names them. */
const AgentInterfaceChoiceSchema = z
	.strictObject({
		number: interfaceOption.nullable(),
		label: interfaceField,
		meaning: z
			.enum(['allow', 'allow-in-conversation', 'allow-always', 'deny', 'write-in', 'trust', 'exit'])
			.nullable(),
		writesSettings: z.boolean(),
	})
	.readonly();
const interfaceChoices = z.array(AgentInterfaceChoiceSchema).min(1).max(9).readonly();
/** Options numbered from one in the order drawn, as a digit chooses them. */
const numbered = (options: readonly { readonly number: number | null }[]) =>
	options.every((option, index) => option.number === index + 1);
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
		answer: z
			.string()
			.refine((value) => isWrittenText(value, 64 * 1024))
			.nullable(),
	})
	.refine(({ answer, state }) => state === 'answered' || answer === null)
	.readonly();
/** What the Agent's screen shows, read whole. */
const AgentInterfaceSurfaceSchema = z.discriminatedUnion('kind', [
	z
		.strictObject({
			kind: z.literal('main'),
			busy: z.boolean(),
			draft: z.boolean(),
			menu: z.boolean(),
			queued: z
				.array(z.strictObject({ text: interfaceText, sendable: z.boolean() }).readonly())
				.max(16)
				.readonly(),
			subagent: z
				.strictObject({ name: interfaceField, tool: interfaceField, call: interfaceCall })
				.readonly()
				.nullable(),
			/** Null where the Agent's screen does not tell it, as a narrow one may not. */
			mode: AgentInterfaceModeSchema.nullable(),
			/** The model and its effort as drawn, or null where the Agent's screen does not tell it. */
			model: interfaceField.nullable(),
			/** The Agent's list of models while it is open, which then takes every key. */
			models: AgentInterfaceModelsSchema.nullable(),
			/**
			 * The side question the Agent shows above its prompt box, which still takes messages and
			 * the other intents beside it; absent while it shows none, which a page or the list of
			 * models hides, and wherever the handshake does not list `agent-side-question`.
			 */
			sideQuestion: AgentInterfaceSideQuestionSchema.optional(),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('dialog'),
			dialog: z.enum(['command', 'file-write']),
			subject: interfaceSubject,
			options: interfaceChoices.refine(numbered),
		})
		.readonly(),
	z
		.strictObject({
			kind: z.literal('question'),
			index: interfaceCount.min(1),
			total: interfaceCount.min(1),
			question: interfaceField,
			options: interfaceChoices.refine(numbered),
			skippable: z.boolean(),
			writing: z.boolean(),
			/**
			 * The side question the Agent shows above its question, as on the main surface; an
			 * `answer` leaves it open, and a `skip` or a `write-in` closes it first.
			 */
			sideQuestion: AgentInterfaceSideQuestionSchema.optional(),
		})
		.refine(({ index, total }) => index <= total)
		.readonly(),
	/** The Agent asks whether to trust its folder; no intent answers it, so the terminal takes over. */
	z
		.strictObject({
			kind: z.literal('trust'),
			subject: interfaceSubject,
			options: interfaceChoices.refine(
				(options) => numbered(options) || options.every((option) => option.number === null),
			),
		})
		.readonly(),
	/**
	 * The Agent's own list of earlier conversations is open; a `resume` leaves it first. Only where
	 * the handshake lists `agent-earlier-conversations`; elsewhere it reads as `unknown`.
	 */
	z.strictObject({ kind: z.literal('conversations') }).readonly(),
	/**
	 * A page the Agent shows in its prompt box's place, a sub-agent's page or one of its own that a
	 * command opened, takes every key until it closes; `close-page` closes it. One that is
	 * `asking` about a call names no key for that: its Esc answers the call. Only where the
	 * handshake lists `agent-close-page`; elsewhere it reads as `unknown`.
	 */
	z.strictObject({ kind: z.literal('page'), asking: z.boolean() }).readonly(),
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
				'draft-present',
				'state-changed',
				'not-delivered',
				'unsupported',
			])
			.nullable(),
		/**
		 * After a start that went back to its draft because the Agent stopped (`exited`), the rows of
		 * its terminal's screen as the Server last read them; only where the handshake lists
		 * `agent-drafts`.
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
	})
	.refine(({ reason, state }) => (state === 'failed') === (reason !== null))
	.refine(
		({ reason, rows, state }) => rows === undefined || (state === 'failed' && reason === 'exited'),
	)
	.readonly();
/**
 * What the Server reads of an Agent's interface: a surface; `unknown`, where the terminal itself
 * takes over; `pending` while no fresh reading is at hand; or why there is none.
 */
const AgentInterfaceSchema = z.discriminatedUnion('kind', [
	z.strictObject({ kind: z.literal('read'), surface: AgentInterfaceSurfaceSchema }).readonly(),
	z.strictObject({ kind: z.literal('unknown') }).readonly(),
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
	/** How far an intent on the Presentation's Agent got. */
	z
		.strictObject({
			kind: z.literal('interface-acted'),
			presentationId: TerminalPresentationIdSchema,
			binding: WorkbenchPresentationBindingSchema,
			result: AgentInterfaceResultSchema,
			/**
			 * The draft that refused the intent, as the prompt box draws it with its rows joined by line
			 * breaks, which a `clear-input` names; null where the box shows only part of it. Only with a
			 * `draft-present` refusal, and only where the handshake lists `agent-clear-input`.
			 */
			draftText: interfaceText.nullable().optional(),
		})
		.refine(
			({ draftText, result }) =>
				draftText === undefined ||
				(result.status === 'refused' && result.reason === 'draft-present'),
		)
		.readonly(),
	/** The interface the Presentation's Agent shows; `binding` is null only while it has no terminal. */
	z
		.strictObject({
			kind: z.literal('interface'),
			presentationId: TerminalPresentationIdSchema,
			binding: WorkbenchPresentationBindingSchema.nullable(),
			interface: AgentInterfaceSchema,
			/**
			 * The first message of the Agent's start in that terminal, or null while it holds none; only
			 * where the handshake lists `agent-start-message`.
			 */
			start: AgentInterfaceStartSchema.nullable().optional(),
		})
		.refine(
			({ binding, interface: read }) =>
				binding !== null || (read.kind !== 'read' && read.kind !== 'unknown'),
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
