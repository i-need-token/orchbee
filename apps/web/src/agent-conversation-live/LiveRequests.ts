import type {
	ApprovalOption,
	ConversationApprovalSubject,
	ConversationQuestion,
	ConversationRequestRecord,
	PendingApproval,
	PendingQuestions,
	PendingRequest,
} from '../agent-conversation-model';
import type { PendingAnswer } from '../agent-conversation-view';
import type {
	LiveAnswerResult,
	LiveAskedIn,
	LiveInterfaceAct,
	LiveInterfaceIntent,
	LiveInterfaceOption,
	LiveInterfaceReading,
	LiveInterfaceSubagentRequest,
	LiveInterfaceSurface,
} from './agent-conversation-live-contract';

const NONE: readonly PendingRequest[] = [];
const DONE: LiveAnswerResult = { kind: 'done' };
const UNCONFIRMED: LiveAnswerResult = { kind: 'unconfirmed' };
const STATE_CHANGED: LiveAnswerResult = { kind: 'refused', reason: 'state-changed' };
const BUSY: LiveAnswerResult = { kind: 'refused', reason: 'busy' };
/** The words of the way out of a question that Antigravity CLI offers, as its screen names it. */
const SKIP = 'Skip';

/** What an option does, as an approval's card words it; one Orchbee cannot word keeps its label. */
const APPROVAL_KINDS: Readonly<
	Record<NonNullable<LiveInterfaceOption['meaning']>, ApprovalOption['kind']>
> = {
	allow: 'allow-once',
	'allow-always': 'allow-always',
	'allow-in-conversation': 'allow-session',
	deny: 'reject',
	exit: 'other',
	trust: 'other',
	'write-in': 'other',
};

/**
 * What the Agent's screen asks of the person, as a card shows it: the request, and the intents that
 * answer it, each of which names what the screen showed.
 */
interface Asked {
	/** What shows on the card, which changes exactly where what the screen asks does. */
	readonly key: string;
	readonly request: (id: string, createdAt: number, submitting: boolean) => PendingRequest;
	/** The intent that carries an answer; null for one that names nothing the screen shows. */
	readonly answer: (answer: PendingAnswer) => LiveInterfaceIntent | null;
	/** The intent that takes the way out instead of an answer; null where the screen offers none. */
	readonly dismiss: LiveInterfaceIntent | null;
	/** Whether an answer or the way out brings the next of several questions to the screen. */
	readonly leadsOn: boolean;
}

function approvalOption(option: LiveInterfaceOption, index: number): ApprovalOption {
	return {
		danger: false,
		id: String(index + 1),
		kind: option.meaning === null ? 'other' : APPROVAL_KINDS[option.meaning],
		original: option.label,
		scope: null,
		writesAgentConfig: option.writesSettings,
	};
}

function approvalRequest(
	options: {
		readonly subject: ConversationApprovalSubject;
		readonly input: string | null;
		readonly origin: PendingApproval['origin'];
		readonly options: readonly ApprovalOption[];
	},
	id: string,
	createdAt: number,
	submitting: boolean,
): PendingApproval {
	return {
		approval: {
			changes: [],
			editable: false,
			explanation: null,
			input: options.input === null ? null : { kind: 'inline', text: options.input },
			options: options.options,
			sandboxNote: null,
			stepId: null,
			subject: options.subject,
			workingDirectory: null,
		},
		blocking: true,
		createdAt,
		cursor: null,
		expiresAt: null,
		id,
		kind: 'approval',
		origin: options.origin,
		state: submitting ? 'submitting' : 'open',
	};
}

/** A confirmation of a command or a file write, which a numbered option answers. */
function dialogAsked(surface: Extract<LiveInterfaceSurface, { kind: 'dialog' }>): Asked | null {
	const { dialog, subject } = surface;
	// A choice is made by its number, which every option of a confirmation has.
	const numbers = surface.options.map((option) => option.number);
	if (numbers.some((number) => number === null)) return null;
	const options = surface.options.map(approvalOption);
	const shown: ConversationApprovalSubject =
		dialog === 'command'
			? { command: subject.join('\n'), kind: 'command' }
			: { kind: 'create', path: subject.join('') };
	return {
		answer: ({ optionId }) => {
			const at = options.findIndex((option) => option.id === optionId);
			const option = surface.options[at];
			if (option?.number === null || option === undefined) return null;
			return { dialog, kind: 'choose', label: option.label, option: option.number, subject };
		},
		dismiss: null,
		key: JSON.stringify(['dialog', dialog, subject, surface.options]),
		leadsOn: false,
		request: (id, createdAt, submitting) =>
			approvalRequest(
				{ input: null, options, origin: { kind: 'main' }, subject: shown },
				id,
				createdAt,
				submitting,
			),
	};
}

/**
 * A question, alone or one of several the Agent asks one at a time, whose options are the Agent's own
 * words and whose last option, where it writes an answer, is the person's own. One whose box for an
 * answer is open only the terminal answers.
 */
function questionAsked(surface: Extract<LiveInterfaceSurface, { kind: 'question' }>): Asked | null {
	if (surface.writing) return null;
	const { index, total } = surface;
	const own = surface.options.at(-1)?.meaning === 'write-in';
	const choices = own ? surface.options.slice(0, -1) : surface.options;
	if (choices.some((option) => option.number === null || option.meaning === 'write-in')) {
		return null;
	}
	const question: ConversationQuestion = {
		allowsNote: false,
		allowsOther: own,
		header: null,
		id: 'question',
		multiple: false,
		options: choices.map((option) => ({
			description: null,
			id: String(option.number),
			label: option.label,
			preview: null,
			recommended: false,
		})),
		title: surface.question,
	};
	const asked = surface.question;
	return {
		answer: ({ answers }) => {
			const [given] = answers;
			if (given === undefined) return null;
			if (given.other !== null) return { kind: 'write-in', question: asked, text: given.other };
			const option = choices.find((choice) => String(choice.number) === given.optionIds[0]);
			if (option?.number === null || option === undefined) return null;
			return { kind: 'answer', label: option.label, option: option.number, question: asked };
		},
		dismiss: surface.skippable ? { kind: 'skip', question: asked } : null,
		key: JSON.stringify(['question', index, total, asked, surface.options, surface.skippable]),
		leadsOn: index < total,
		request: (id, createdAt, submitting): PendingQuestions => ({
			blocking: true,
			createdAt,
			cursor: null,
			expiresAt: null,
			id,
			kind: 'question',
			origin: { kind: 'main' },
			questions: {
				allowsPartial: false,
				dismiss: surface.skippable ? SKIP : null,
				position: total === 1 ? null : { count: total, index },
				questions: [question],
			},
			state: submitting ? 'submitting' : 'open',
		}),
	};
}

function subagentOption(id: 'approve' | 'deny', kind: ApprovalOption['kind']): ApprovalOption {
	return { danger: false, id, kind, original: '', scope: null, writesAgentConfig: false };
}

/** What the person can do with what a subagent waits for. */
const SUBAGENT_OPTIONS = [
	subagentOption('approve', 'allow-once'),
	subagentOption('deny', 'reject'),
];

/**
 * What a subagent waits for the person to approve or refuse. Antigravity CLI sometimes draws a call
 * without what it would do, which no one can decide on from a card, so only its terminal answers it.
 */
function subagentAsked(subagent: LiveInterfaceSubagentRequest): Asked | null {
	const { call, name, tool } = subagent;
	if (call.endsWith('()')) return null;
	return {
		answer: ({ optionId }) =>
			optionId === 'approve' || optionId === 'deny' ? { call, kind: optionId, name } : null,
		dismiss: null,
		key: JSON.stringify(['subagent', name, tool, call]),
		leadsOn: false,
		request: (id, createdAt, submitting) =>
			approvalRequest(
				{
					input: call,
					options: SUBAGENT_OPTIONS,
					origin: { kind: 'subagent', name, stepId: null },
					subject: { kind: 'tool', name: tool, server: null },
				},
				id,
				createdAt,
				submitting,
			),
	};
}

/**
 * The Agent's question whether to trust its folder, which it asks before it starts and an option of
 * its own answers, chosen by its label: the folder shows in Orchbee's words, the options in the
 * Agent's, as only it knows what each does beyond trusting the folder or not.
 */
function trustAsked(surface: Extract<LiveInterfaceSurface, { kind: 'trust' }>): Asked {
	const { subject } = surface;
	const options = surface.options.map(approvalOption);
	return {
		answer: ({ optionId }) => {
			const option = surface.options[options.findIndex((one) => one.id === optionId)];
			return option === undefined ? null : { kind: 'trust', label: option.label, subject };
		},
		dismiss: null,
		key: JSON.stringify(['trust', subject, surface.options]),
		leadsOn: false,
		request: (id, createdAt, submitting) =>
			approvalRequest(
				{
					input: null,
					options,
					origin: { kind: 'main' },
					subject: { kind: 'trust', path: subject.join('') },
				},
				id,
				createdAt,
				submitting,
			),
	};
}

/**
 * What a surface asks of the person that a card shows; null where it asks nothing a card can show,
 * as the Agent's question whether to trust its folder where the Session takes no answer to it.
 */
function askedBy(surface: LiveInterfaceSurface, trust: boolean): Asked | null {
	switch (surface.kind) {
		case 'main':
			return surface.subagent === null ? null : subagentAsked(surface.subagent);
		case 'dialog':
			return dialogAsked(surface);
		case 'question':
			return questionAsked(surface);
		case 'trust':
			return trust ? trustAsked(surface) : null;
		case 'conversations':
		case 'page':
			return null;
	}
}

/** Whether a surface asks something of the person that only the terminal answers. */
function asksInTerminal(surface: LiveInterfaceSurface, trust: boolean): boolean {
	// The Agent's list of its earlier conversations asks nothing: the view's own list stands in for it.
	if (surface.kind === 'conversations') return false;
	const asks = surface.kind !== 'main' || surface.subagent !== null;
	return asks && askedBy(surface, trust) === null;
}

/** A request the Agent's screen shows, as its card shows it. */
interface Shown {
	readonly asked: Asked;
	readonly id: string;
	readonly createdAt: number;
	/** Whether an answer given here is on its way, which moves the screen on by itself. */
	submitting: boolean;
	/** Whether the last answer given here went without its effect showing, so it may have taken effect. */
	unsure: boolean;
	/**
	 * The reading at hand when the screen showed an answer given here taken, after which the request
	 * is over: a later reading that shows it again is the Agent asking anew. Null until then.
	 */
	answeredWith: Known | null;
}

/** A reading of the screen that says what it shows: a surface, or that there is none to read. */
type Known = Extract<LiveInterfaceReading, { kind: 'none' | 'read' }>;

/**
 * What the Agent's screen asks of the person, as cards in its conversation, and the person's answers
 * to it, which Orchbee types there for them. A request shows while the screen shows it. A screen the
 * Session cannot read, or a page in the input box's place, hands over to the terminal: the card
 * steps aside until the screen reads again, and comes back as it was where the request still
 * stands. One the screen moved on from leaves a line in the conversation where Antigravity CLI's
 * own record keeps none, a confirmation's or a subagent's: what the person chose here, or that it
 * was dealt with in the terminal.
 */
export class LiveRequests {
	readonly #act: LiveInterfaceAct;
	readonly #changed: () => void;
	#current: Shown | null = null;
	#disposed = false;
	/** Leaves a line in the conversation where it stands now. */
	readonly #leave: (record: ConversationRequestRecord) => void;
	/** The last reading that said what the screen shows, which stands until another does. */
	#reading: Known = { kind: 'none' };
	#serial = 0;
	/** Whether the Session takes an answer to the Agent's question whether to trust its folder. */
	readonly #trust: boolean;
	/** Whether the screen shows something the Session cannot read, over what it read last. */
	#unknown = false;
	/** The page the screen shows in its input box's place, over what it read last; null for none. */
	#page: Extract<LiveInterfaceSurface, { kind: 'page' }> | null = null;

	constructor(
		act: LiveInterfaceAct,
		changed: () => void,
		leave: (record: ConversationRequestRecord) => void,
		trust: boolean,
	) {
		this.#act = act;
		this.#changed = changed;
		this.#leave = leave;
		this.#trust = trust;
	}

	/** Takes what the Session reads of the Agent's screen now; no fresh reading changes nothing. */
	read(reading: LiveInterfaceReading): void {
		if (this.#disposed || reading.kind === 'pending') return;
		// A screen the Session cannot read for a moment leaves the page it read last.
		if (reading.kind !== 'unknown') {
			this.#page =
				reading.kind === 'read' && reading.surface.kind === 'page' ? reading.surface : null;
		}
		if (reading.kind === 'unknown' || this.#page !== null) {
			this.#unknown = true;
		} else {
			this.#unknown = false;
			this.#reading = reading;
			this.#take();
		}
		this.#changed();
	}

	/** What the screen asks that a card shows. */
	pending(): readonly PendingRequest[] {
		const current = this.#shownNow();
		if (current === null) return NONE;
		const submitting = current.submitting || current.answeredWith !== null;
		return [current.asked.request(current.id, current.createdAt, submitting)];
	}

	/**
	 * Where what the screen asks is dealt with now: in the conversation while a card shows it, or
	 * an answer from one is on its way or just taken; in the terminal for what no card shows; nowhere
	 * for a screen read as asking nothing.
	 */
	askedIn(): LiveAskedIn {
		const current = this.#current;
		if (current?.submitting === true) return 'conversation';
		// A page asks only about a subagent's call, which only the terminal answers.
		if (this.#page !== null) return this.#page.asking ? 'terminal' : 'nowhere';
		if (this.#unknown) return null;
		if (current !== null) return 'conversation';
		const reading = this.#reading;
		if (reading.kind !== 'read') return null;
		return asksInTerminal(reading.surface, this.#trust) ? 'terminal' : 'nowhere';
	}

	answer(answer: PendingAnswer): Promise<LiveAnswerResult> {
		const current = this.#shownNow();
		const intent = current?.id === answer.requestId ? current.asked.answer(answer) : null;
		if (current === null || intent === null) return Promise.resolve(STATE_CHANGED);
		return this.#run(current, intent, answer.optionId);
	}

	dismiss(requestId: string): Promise<LiveAnswerResult> {
		const current = this.#shownNow();
		const intent = current?.id === requestId ? current.asked.dismiss : null;
		if (current === null || intent === null) return Promise.resolve(STATE_CHANGED);
		return this.#run(current, intent, null);
	}

	dispose(): void {
		this.#disposed = true;
	}

	/**
	 * The request whose card shows now, if one does. An answered one goes at once, but for a question
	 * with another after it, whose card stays until the next one takes its place.
	 */
	#shownNow(): Shown | null {
		const current = this.#current;
		if (current === null || (current.answeredWith !== null && !current.asked.leadsOn)) return null;
		return this.#unknown && !current.submitting ? null : current;
	}

	/**
	 * The request as the last reading has it. The screens an answer on its way passes through change
	 * nothing until its outcome settles it. Nor does the last of them, read before the screen showed
	 * the answer taken, until a fresh reading follows it, unless it has moved on already: to another
	 * request, as the next of several questions, or to the input box.
	 */
	#take(): void {
		const current = this.#current;
		if (current?.submitting === true) return;
		const reading = this.#reading;
		const asked = reading.kind === 'read' ? askedBy(reading.surface, this.#trust) : null;
		if (current?.answeredWith === reading && reading.kind === 'read') {
			const passing =
				asked === null ? reading.surface.kind !== 'main' : asked.key === current.asked.key;
			if (passing) return;
		}
		if (current !== null && current.answeredWith === null && current.asked.key === asked?.key) {
			return;
		}
		if (current !== null) this.#left(current, reading.kind === 'read');
		this.#serial += 1;
		this.#current =
			asked === null
				? null
				: {
						answeredWith: null,
						asked,
						createdAt: Date.now(),
						id: `screen-${String(this.#serial)}`,
						submitting: false,
						unsure: false,
					};
	}

	async #run(
		current: Shown,
		intent: LiveInterfaceIntent,
		optionId: string | null,
	): Promise<LiveAnswerResult> {
		if (current.submitting || current.answeredWith !== null) return BUSY;
		current.submitting = true;
		this.#changed();
		const outcome = await this.#act(intent);
		current.submitting = false;
		if (outcome.kind === 'confirmed') current.answeredWith = this.#reading;
		else if (outcome.kind === 'unknown') current.unsure = true;
		if (this.#disposed) return outcome.kind === 'refused' ? outcome : DONE;
		if (outcome.kind === 'confirmed') {
			const request = current.asked.request(current.id, current.createdAt, false);
			if (request.kind === 'approval') {
				const option = request.approval.options.find(({ id }) => id === optionId) ?? null;
				this.#leave(this.#record(request, 'answered', option));
			}
		}
		this.#take();
		this.#changed();
		if (outcome.kind === 'confirmed') return DONE;
		return outcome.kind === 'refused' ? outcome : UNCONFIRMED;
	}

	/**
	 * A request the screen moved on from: one no answer given here settled, which the screen left
	 * for another reading, was dealt with in the terminal. One whose answer may have taken effect,
	 * an Agent gone, or a stream that ended leaves no line.
	 */
	#left(left: Shown, read: boolean): void {
		if (left.answeredWith !== null || left.unsure || !read) return;
		const request = left.asked.request(left.id, left.createdAt, false);
		if (request.kind === 'approval') this.#leave(this.#record(request, 'elsewhere', null));
	}

	#record(
		request: PendingApproval,
		outcome: 'answered' | 'elsewhere',
		option: ApprovalOption | null,
	): ConversationRequestRecord {
		return {
			blocking: true,
			id: `${request.id}:record`,
			kind: 'request',
			origin: request.origin,
			outcome,
			request: { kind: 'approval', note: null, option, subject: request.approval.subject },
			time: Date.now(),
		};
	}
}
