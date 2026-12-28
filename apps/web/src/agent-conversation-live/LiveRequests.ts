import type {
	AgentConversation,
	ApprovalOption,
	ApprovalScope,
	ConversationApproval,
	ConversationFileChange,
	ConversationQuestion,
	ConversationRequestRecord,
	PendingApproval,
	PendingQuestions,
	PendingRequest,
} from '../agent-conversation-model';
import { editDiff, subagentName } from '../agent-conversation-policy';
import type { PendingAnswer } from '../agent-conversation-view';
import type { LiveAnswerResult } from './agent-conversation-live-contract';
import { subjectOf } from './drawn-files';
import type {
	LiveInterfaceIntent,
	LiveInterfaceOption,
	LiveInterfaceOutcome,
	LiveInterfaceReading,
	LiveInterfaceSubagentRequest,
	LiveInterfaceSurface,
} from './live-interface-contract';
import type { LiveDriver } from './LiveDriver';
import type { LivePageWatch } from './LivePageWatch';
import { LiveWaits } from './LiveWaits';
import type { SubagentOwnCall } from './SubagentCall';
import { subagentRequestWords } from './subagentRequestWords';
import { withoutSpace } from './withoutSpace';

const NONE: readonly PendingRequest[] = [];
const DONE: LiveAnswerResult = { kind: 'done' };
const UNCONFIRMED: LiveAnswerResult = { kind: 'unconfirmed' };
const CHANGED = { kind: 'refused', reason: 'state-changed' } as const;
const BUSY: LiveAnswerResult = { kind: 'refused', reason: 'busy' };
/** The words of the way out of a question that Antigravity CLI offers, as its screen names it. */
const SKIP = 'Skip';
/** How long the Session's reading may lag behind a subagent's page that opened. */
const PAGE_MS = 3_000;
/** What the Agent would do to a file it has no leave for, and the file, as its screen names both. */
const ACCESS = /^(\p{L}[\p{L} ]*):\s+(.+)$/su;
/** Other names Antigravity CLI has for a tool, by which it may draw a request for a moment at first. */
const TOOL_NAMES: ReadonlyMap<string, string> = new Map([
	['ReadFile', 'Read'],
	['RunCommand', 'Bash'],
]);
/** The Agent's words for what only reads a file or folder. */
const READS = /^(?:list|read|search|view)\b/iu;
/** Antigravity CLI's words for a file that is not in its workspace, where that is why it asks. */
const OUTSIDE = 'outside workspace';
/** What it says an option goes for from then on: every such file, or the commands that start so. */
const OUTSIDE_FILES = /\bnon-workspace access$/u;
const COMMANDS =
	/\bcommands that start with '(.+)'(?: in this conversation| \(Persist to [^)]*\))?$/su;

/** What an option does, as an approval's card words it; one Orchbee cannot word keeps its label. */
const APPROVAL_KINDS: Readonly<
	Record<NonNullable<LiveInterfaceOption['meaning']>, ApprovalOption['kind']>
> = {
	allow: 'allow-once',
	'allow-always': 'allow-always',
	'allow-in-conversation': 'allow-session',
	deny: 'reject',
	'deny-always': 'reject-always',
	'deny-in-conversation': 'reject-session',
	exit: 'trust-not',
	trust: 'trust',
	'write-in': 'other',
};

/** What carries an answer to the Agent's screen. */
interface Deed {
	readonly intent: LiveInterfaceIntent;
	/**
	 * For what the Agent's screen names only the tool of, the call the card shows, as `callAsked` has
	 * it: the intent opens the page that shows the call whole, and only just that one is then approved
	 * there.
	 */
	readonly approves?: string;
}

/**
 * What the Agent's screen asks of the person, as a card shows it: the request, and what carries each
 * answer to it, which names what the screen showed.
 */
interface Asked {
	/** What shows on the card, which changes exactly where what the screen asks does. */
	readonly key: string;
	readonly request: (id: string, createdAt: number, submitting: boolean) => PendingRequest;
	/** What carries an answer; null for one that names nothing the screen shows. */
	readonly answer: (answer: PendingAnswer) => Deed | null;
	/** The intent that takes the way out instead of an answer; null where the screen offers none. */
	readonly dismiss: LiveInterfaceIntent | null;
	/**
	 * What a confirmation asks and offers, in the Agent's own words, and whether the screen says what
	 * kind of one it is, which it does not before the Agent has drawn all of it; null for anything else.
	 */
	readonly confirmation: { readonly known: boolean; readonly words: string } | null;
	/** Whether an answer or the way out brings the next of several questions to the screen. */
	readonly leadsOn: boolean;
	/**
	 * The subagent that asks, and whether the card shows all of what it asks, as its own page does and
	 * the line above the Agent's input box may not; null for the Agent itself.
	 */
	readonly subagent: { readonly name: string; readonly whole: boolean } | null;
}

function approvalScope(label: string): ApprovalScope | null {
	const start = COMMANDS.exec(label)?.[1];
	if (start !== undefined) return { kind: 'commands', start };
	return OUTSIDE_FILES.test(label) ? { kind: 'outside' } : null;
}

function approvalOption(option: LiveInterfaceOption, index: number): ApprovalOption {
	return {
		danger: false,
		id: String(index + 1),
		kind: option.meaning === null ? 'other' : APPROVAL_KINDS[option.meaning],
		original: option.label,
		scope: approvalScope(option.label),
		writesAgentConfig: option.writesSettings,
	};
}

/** What an approval's card shows beyond its title and its options. */
type ApprovalFacts = Pick<ConversationApproval, 'subject'> &
	Partial<Pick<ConversationApproval, 'changes' | 'explanation' | 'input' | 'outside'>>;

function approvalRequest(
	facts: ApprovalFacts,
	options: readonly ApprovalOption[],
	origin: PendingApproval['origin'] = { kind: 'main' },
): Asked['request'] {
	return (id, createdAt, submitting): PendingApproval => ({
		approval: {
			changes: [],
			editable: false,
			explanation: null,
			input: null,
			options,
			sandboxNote: null,
			stepId: null,
			workingDirectory: null,
			...facts,
		},
		blocking: true,
		createdAt,
		cursor: null,
		expiresAt: null,
		id,
		kind: 'approval',
		origin,
		state: submitting ? 'submitting' : 'open',
	});
}

/** The commands of the calls in the last turn that have no result yet, one of which a confirmation asks. */
function openCommands({ entries }: AgentConversation): readonly string[] {
	const last = entries.at(-1);
	if (last?.kind !== 'turn') return [];
	return last.items.flatMap((item) =>
		item.kind === 'tool' && item.status === 'running' && item.command !== null
			? [item.command.commandLine]
			: [],
	);
}

/**
 * The command a confirmation shows, whole: Antigravity CLI cuts a long one short and ends it with
 * `...`, while its record holds the call it asks about as one of those `open`. Nobody should allow a
 * command whose end they were not shown.
 */
function wholeCommand(shown: string, open: readonly string[]): string {
	const cut = /^(.*?)\s*(?:\.{3}|…)$/su.exec(shown)?.[1];
	if (cut === undefined) return shown;
	const start = withoutSpace(cut);
	const whole = new Set(open.filter((command) => withoutSpace(command).startsWith(start)));
	const [only] = whole;
	return whole.size === 1 && only !== undefined ? only : shown;
}

/**
 * What the Agent's screen shows of a change to the file at `path`: the lines it has room for, each
 * numbered within the change alone. None where it shows none of them.
 */
function shownChange(
	rows: readonly string[],
	path: string,
	change: 'created' | 'edited',
): readonly ConversationFileChange[] {
	const lines = editDiff(rows, 'change');
	if (lines === null) return [];
	const { added, diff, removed, unshown } = lines;
	return [
		{ added, change, diff: { kind: 'inline', text: diff }, movedTo: null, path, removed, unshown },
	];
}

/**
 * What a confirmation asks to allow, in the words a card has for it, else in the Agent's own; `open`
 * are the commands its record says wait.
 */
function dialogFacts(
	surface: Extract<LiveInterfaceSurface, { kind: 'dialog' }>,
	open: readonly string[],
): ApprovalFacts {
	const { detail, dialog, question, reason, subject, title } = surface;
	const name = subject.join('');
	const outside = reason === OUTSIDE;
	const explained = (rows: readonly string[]): string | null =>
		[...(outside || reason === null ? [] : [reason]), ...rows].join('\n').trim() || null;
	switch (dialog) {
		case 'command':
			return {
				explanation: explained([]),
				subject: { command: wholeCommand(subject.join('\n'), open), kind: 'command' },
			};
		case 'file-write':
			return {
				changes: shownChange(detail, name, 'created'),
				explanation: explained([]),
				outside,
				subject: { kind: 'create', path: name },
			};
		case 'file-edit':
			return {
				changes: shownChange(detail, name, 'edited'),
				explanation: explained([]),
				outside,
				subject: { kind: 'edit', path: name },
			};
		case 'file-access': {
			const [, access = '', path = name] = ACCESS.exec(name) ?? [];
			const reads = READS.test(access);
			return {
				// What does more than read it says so in the Agent's own words.
				explanation: explained(reads ? [] : [name]),
				outside,
				subject: { kind: 'access', path, reads },
			};
		}
		case 'tool': {
			// A tool of its own goes by that word and its name, an MCP one by its server's name and its own.
			const tool = name.replace(/^tool:/u, '');
			const at = tool.indexOf('/');
			return {
				explanation: explained([]),
				subject:
					at > 0
						? { kind: 'tool', name: tool.slice(at + 1), server: tool.slice(0, at) }
						: { kind: 'tool', name: tool === '' ? title : tool, server: null },
			};
		}
		case 'other':
			return {
				explanation: explained([...subject, ...detail]),
				subject: { kind: 'other', question: question === '' ? title : question },
			};
	}
}

/** A confirmation, which a numbered option answers. */
function dialogAsked(
	surface: Extract<LiveInterfaceSurface, { kind: 'dialog' }>,
	open: readonly string[],
): Asked | null {
	const { detail, dialog, question, reason, subject, title } = surface;
	// A choice is made by its number, which every option of a confirmation has.
	if (surface.options.some((option) => option.number === null)) return null;
	const options = surface.options.map(approvalOption);
	return {
		answer: ({ optionId }) => {
			const option = surface.options[options.findIndex((one) => one.id === optionId)];
			if (option?.number === null || option === undefined) return null;
			const { label, number } = option;
			return { intent: { dialog, kind: 'choose', label, option: number, subject, title } };
		},
		confirmation: {
			known: dialog !== 'other',
			words: JSON.stringify([question, surface.options.map(({ label }) => label)]),
		},
		dismiss: null,
		key: JSON.stringify(['dialog', dialog, title, subject, detail, reason, surface.options]),
		leadsOn: false,
		request: approvalRequest(dialogFacts(surface, open), options),
		subagent: null,
	};
}

/**
 * A question, alone or one of several the Agent asks one at a time, whose options are the Agent's own
 * words and whose last option, where it writes an answer, is the person's own. Several options with
 * words of the person's own beside them go as one answer in words, which the Agent takes instead.
 */
function questionAsked(surface: Extract<LiveInterfaceSurface, { kind: 'question' }>): Asked | null {
	const { index, multiple, total } = surface;
	const own = surface.options.at(-1)?.meaning === 'write-in';
	const choices = own ? surface.options.slice(0, -1) : surface.options;
	if (choices.some((option) => option.number === null || option.meaning === 'write-in')) {
		return null;
	}
	const checked = choices.filter((option) => option.checked === true);
	// A text the box shows only in part reads as null, and stays there.
	const other = surface.writing?.text ?? '';
	const question: ConversationQuestion = {
		allowsNote: false,
		allowsOther: own,
		begun:
			checked.length === 0 && other === ''
				? undefined
				: {
						optionIds: checked.map(({ number }) => String(number)),
						other: other === '' ? null : other,
					},
		header: null,
		id: 'question',
		multiple,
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
	const chosenOf = (ids: readonly string[]): { label: string; option: number }[] =>
		choices.flatMap(({ label, number }) =>
			number !== null && ids.includes(String(number)) ? [{ label, option: number }] : [],
		);
	return {
		answer: ({ answers }) => {
			const [given] = answers;
			if (given === undefined) return null;
			const chosen = chosenOf(given.optionIds);
			if (given.other !== null) {
				const text = [...chosen.map(({ label }) => label), given.other].join(', ');
				return { intent: { kind: 'write-in', question: asked, text } };
			}
			const [first] = chosen;
			if (first === undefined) return null;
			return {
				intent: multiple
					? { chosen, kind: 'answer-many', question: asked }
					: { kind: 'answer', question: asked, ...first },
			};
		},
		confirmation: null,
		dismiss: surface.skippable ? { kind: 'skip', question: asked } : null,
		key: JSON.stringify([
			'question',
			index,
			total,
			asked,
			multiple,
			surface.options.map(({ label, number }) => [number, label]),
			surface.skippable,
		]),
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
		subagent: null,
	};
}

function subagentOption(
	id: 'approve' | 'deny' | 'inspect',
	kind: ApprovalOption['kind'],
): ApprovalOption {
	return { danger: false, id, kind, original: '', scope: null, writesAgentConfig: false };
}

/** What the person can do with what a subagent waits for. */
const SUBAGENT_OPTIONS = [
	subagentOption('approve', 'allow-once'),
	subagentOption('deny', 'reject'),
];
/** The same where the Agent's screen does not say what that is yet. */
const SUBAGENT_UNSHOWN = [subagentOption('inspect', 'inspect'), subagentOption('deny', 'reject')];

/**
 * What a subagent waits to do, in the words a card has for it, else in the Agent's own, which has
 * other names for the same tools once the main turn is over; `change` is what an edit or a new file
 * would change by the subagent's own record, where that tells it.
 */
function subagentFacts(
	asked: LiveInterfaceSubagentRequest,
	change: ConversationFileChange | null,
): ApprovalFacts {
	const { call, tool } = asked;
	const { command, path } = subagentRequestWords(asked);
	switch (tool) {
		case 'Bash':
		case 'RunCommand':
			return { subject: { command, kind: 'command' } };
		case 'Create':
		case 'Edit':
			return change === null
				? { subject: { kind: tool === 'Create' ? 'create' : 'edit', path } }
				: { changes: [change], subject: subjectOf(change, path) };
		case 'Read':
		case 'ReadFile':
			return { subject: { kind: 'access', path, reads: true } };
		default:
			return {
				input: { kind: 'inline', text: call },
				subject: { kind: 'tool', name: tool, server: null },
			};
	}
}

/** The call of a subagent's request, the same whichever name its tool has and wherever its lines break. */
function callAsked(asked: LiveInterfaceSubagentRequest): string {
	const { tool } = asked;
	const { command } = subagentRequestWords(asked);
	return `${TOOL_NAMES.get(tool) ?? tool}(${withoutSpace(command)})`;
}

/**
 * What a subagent waits for the person to approve or refuse. Antigravity CLI sometimes draws a call
 * without what it would do: `own` is what the subagent's own record then says, and where that does
 * not tell a command either, the card offers to look before anyone decides.
 */
function subagentAsked(asked: LiveInterfaceSubagentRequest, own: SubagentOwnCall | null): Asked {
	const { call, name, tool } = asked;
	const bare = call.endsWith('()');
	const known = bare && own?.kind === 'command' ? own.command : null;
	const deny: Deed = { intent: { call, kind: 'deny', name } };
	const open: LiveInterfaceIntent = { call, kind: 'open-request', name };
	let facts: ApprovalFacts;
	if (known !== null) facts = { subject: { command: known, kind: 'command' } };
	else if (bare) facts = { subject: { kind: 'tool', name: tool, server: null } };
	else facts = subagentFacts(asked, own?.kind === 'change' ? own.change : null);
	return {
		answer: ({ optionId }) => {
			switch (optionId) {
				case 'approve':
					if (known !== null) {
						return { approves: callAsked({ ...asked, call: `${tool}(${known})` }), intent: open };
					}
					return bare ? null : { intent: { call, kind: 'approve', name } };
				case 'deny':
					return deny;
				case 'inspect':
					return { intent: open };
				default:
					return null;
			}
		},
		confirmation: null,
		dismiss: null,
		key: JSON.stringify(['subagent', name, callAsked(asked), known]),
		leadsOn: false,
		request: approvalRequest(facts, bare && known === null ? SUBAGENT_UNSHOWN : SUBAGENT_OPTIONS, {
			kind: 'subagent',
			name: subagentName(name),
			stepId: null,
		}),
		subagent: { name, whole: !bare },
	};
}

/**
 * The Agent's question whether to trust its folder, which it asks before it starts and an option of
 * its own answers, chosen by its label.
 */
function trustAsked(surface: Extract<LiveInterfaceSurface, { kind: 'trust' }>): Asked {
	const { subject } = surface;
	const options = surface.options.map(approvalOption);
	return {
		answer: ({ optionId }) => {
			const option = surface.options[options.findIndex((one) => one.id === optionId)];
			return option === undefined
				? null
				: { intent: { kind: 'trust', label: option.label, subject } };
		},
		confirmation: null,
		dismiss: null,
		key: JSON.stringify(['trust', subject, surface.options]),
		leadsOn: false,
		request: approvalRequest({ subject: { kind: 'trust', path: subject.join('') } }, options),
		subagent: null,
	};
}

/** What a subagent waits for on `surface`, above the Agent's input box or on its own page. */
function subagentOn(surface: LiveInterfaceSurface): LiveInterfaceSubagentRequest | null {
	if (surface.kind === 'main') return surface.subagent;
	return surface.kind === 'subagent' ? surface.request : null;
}

/**
 * Whether `now` is the request that was `before`: the same on its card, or a confirmation read then
 * before the Agent had drawn all of it.
 */
function asksTheSame(before: Asked, now: Asked): boolean {
	if (before.key === now.key) return true;
	const { confirmation } = before;
	return confirmation?.known === false && confirmation.words === now.confirmation?.words;
}

/** A request the Agent's screen shows, as its card shows it. */
interface Shown {
	/** What the screen shows now, which asks the same wherever it does. */
	asked: Asked;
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

/** A reading of the screen that says what it asks: a surface, or that there is none to read. */
type Known = Extract<LiveInterfaceReading, { kind: 'none' | 'read' }>;

/** The requests' ids so far, and the request whose card shows, for another feed of the conversation. */
export interface RequestNotes {
	readonly serial: number;
	/** What the card shows, by its key, and what it goes by; null for none. */
	readonly shown: (Pick<Shown, 'createdAt' | 'id'> & Pick<Asked, 'key'>) | null;
}

/**
 * What the Agent's screen asks of the person, as cards in its conversation, and the person's answers
 * to it, which Orchbee types there for them. A request shows while the screen shows it; it steps
 * aside while a page of the Agent's or a screen nothing here can read lies over it, and comes back
 * as it was where it still stands. One the screen moved on from leaves a line in the conversation
 * where Antigravity CLI's own record keeps none, a confirmation's or a subagent's: what the person
 * chose here, or that it was dealt with elsewhere.
 */
export class LiveRequests {
	/** The request that showed before, which goes by what it did where the screen still asks it. */
	#before: RequestNotes['shown'];
	readonly #changed: () => void;
	#current: Shown | null = null;
	#disposed = false;
	readonly #driver: LiveDriver;
	/** Leaves a line in the conversation where it stands now. */
	readonly #leave: (record: ConversationRequestRecord) => void;
	/** The commands that have no result yet by the Agent's record. */
	#open: readonly string[] = [];
	/** What stands in the place of the Agent's input box, over what it asks. */
	readonly #pages: LivePageWatch;
	/** The last reading that said what the screen asks, which stands until another does. */
	#reading: Known = { kind: 'none' };
	#serial: number;
	/** What a subagent waits with by its own record, where the Agent's screen leaves it out. */
	#subagentCall: SubagentOwnCall | null = null;
	/** Whether the Session takes an answer to the Agent's question whether to trust its folder. */
	readonly #trust: boolean;
	/** What waits for the page of a subagent to read. */
	readonly #waits = new LiveWaits();

	constructor(
		driver: LiveDriver,
		pages: LivePageWatch,
		changed: () => void,
		leave: (record: ConversationRequestRecord) => void,
		trust: boolean,
		before: RequestNotes | null = null,
	) {
		this.#before = before?.shown ?? null;
		this.#changed = changed;
		this.#driver = driver;
		this.#leave = leave;
		this.#pages = pages;
		this.#serial = before?.serial ?? 0;
		this.#trust = trust;
	}

	notes(): RequestNotes {
		const current = this.#shownNow();
		return {
			serial: this.#serial,
			shown:
				current === null
					? null
					: { createdAt: current.createdAt, id: current.id, key: current.asked.key },
		};
	}

	/**
	 * Takes what the Session reads of the Agent's screen now; one it cannot read, and a page, say
	 * nothing of what the Agent asks.
	 */
	read(reading: LiveInterfaceReading): void {
		if (this.#disposed || reading.kind === 'pending' || reading.kind === 'unknown') return;
		if (reading.kind === 'read') {
			const { surface } = reading;
			if (surface.kind === 'page') return;
			if (surface.kind === 'subagent' && surface.request === null) return;
		}
		this.#reading = reading;
		this.#waits.look();
		this.#take();
		// One the screen asks later in the same words is another.
		if (this.#asked() === null) this.#before = null;
		this.#changed();
	}

	/** Takes the conversation as the Agent's record has it, which holds the calls the screen asks about. */
	recorded(conversation: AgentConversation): void {
		const open = openCommands(conversation);
		if (this.#disposed || JSON.stringify(open) === JSON.stringify(this.#open)) return;
		this.#open = open;
		// A card keeps the command it shows once the call has its result.
		if (open.length === 0) return;
		this.#take();
		this.#changed();
	}

	/** Takes what a subagent waits with where the Agent's screen leaves it out; null for nothing told. */
	setSubagentCall(call: SubagentOwnCall | null): void {
		this.#subagentCall = call;
		if (this.#disposed) return;
		this.#take();
		this.#changed();
	}

	/** What the screen asks that a card shows. */
	pending(): readonly PendingRequest[] {
		const current = this.#shownNow();
		if (current === null) return NONE;
		const submitting = current.submitting || current.answeredWith !== null;
		return [current.asked.request(current.id, current.createdAt, submitting)];
	}

	answer(answer: PendingAnswer): Promise<LiveAnswerResult> {
		const current = this.#shownNow();
		const deed = current?.id === answer.requestId ? current.asked.answer(answer) : null;
		if (current === null || deed === null) return Promise.resolve(CHANGED);
		return this.#run(current, deed, answer.optionId);
	}

	dismiss(requestId: string): Promise<LiveAnswerResult> {
		const current = this.#shownNow();
		const intent = current?.id === requestId ? current.asked.dismiss : null;
		if (current === null || intent === null) return Promise.resolve(CHANGED);
		return this.#run(current, { intent }, null);
	}

	dispose(): void {
		this.#disposed = true;
		this.#waits.end();
	}

	/**
	 * The request whose card shows now, if one does. An answered one goes at once, but for a question
	 * with another after it, whose card stays until the next one takes its place.
	 */
	#shownNow(): Shown | null {
		const current = this.#current;
		if (current === null || (current.answeredWith !== null && !current.asked.leadsOn)) return null;
		const covered = this.#pages.page() !== null || this.#pages.unread() !== null;
		return covered && !current.submitting ? null : current;
	}

	/** What the last reading asks of the person that a card shows; null where it asks nothing. */
	#asked(): Asked | null {
		const reading = this.#reading;
		if (reading.kind !== 'read') return null;
		const { surface } = reading;
		switch (surface.kind) {
			case 'dialog':
				return dialogAsked(surface, this.#open);
			case 'question':
				return questionAsked(surface);
			case 'trust':
				return this.#trust ? trustAsked(surface) : null;
			case 'main':
			case 'subagent': {
				const request = subagentOn(surface);
				return request === null ? null : subagentAsked(request, this.#subagentCall);
			}
			case 'page':
				return null;
		}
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
		const asked = this.#asked();
		if (current?.answeredWith === reading && reading.kind === 'read') {
			const passing =
				asked === null ? reading.surface.kind !== 'main' : asked.key === current.asked.key;
			if (passing) return;
		}
		if (current?.answeredWith === null && asked !== null && asksTheSame(current.asked, asked)) {
			current.asked = asked;
			return;
		}
		if (current !== null) this.#left(current, asked, reading.kind === 'read');
		this.#serial += 1;
		const before = this.#before?.key === asked?.key ? this.#before : null;
		if (before !== null) this.#before = null;
		this.#current =
			asked === null
				? null
				: {
						answeredWith: null,
						asked,
						createdAt: before?.createdAt ?? Date.now(),
						id: before?.id ?? `screen-${String(this.#serial)}`,
						submitting: false,
						unsure: false,
					};
	}

	async #run(current: Shown, deed: Deed, optionId: string | null): Promise<LiveAnswerResult> {
		if (current.submitting || current.answeredWith !== null) return BUSY;
		current.submitting = true;
		this.#changed();
		const outcome = await this.#carryOut(deed);
		current.submitting = false;
		if (outcome.kind === 'confirmed') current.answeredWith = this.#reading;
		else if (outcome.kind === 'unknown') current.unsure = true;
		if (this.#disposed) return outcome.kind === 'refused' ? outcome : DONE;
		if (outcome.kind === 'confirmed') {
			const request = current.asked.request(current.id, current.createdAt, false);
			if (request.kind === 'approval') {
				const option = request.approval.options.find(({ id }) => id === optionId) ?? null;
				// To look at what a subagent asks answers nothing yet.
				if (option?.kind !== 'inspect') this.#leave(this.#record(request, 'answered', option));
			}
		}
		this.#take();
		this.#changed();
		if (outcome.kind === 'confirmed') return DONE;
		return outcome.kind === 'refused' ? outcome : UNCONFIRMED;
	}

	/** Does what `deed` says; what the card approves goes only where the subagent's page shows just that. */
	async #carryOut({ approves, intent }: Deed): Promise<LiveInterfaceOutcome> {
		const outcome = await this.#driver.act(intent);
		if (approves === undefined || outcome.kind !== 'confirmed') return outcome;
		const request = (): LiveInterfaceSubagentRequest | null =>
			this.#reading.kind === 'read' && this.#reading.surface.kind === 'subagent'
				? this.#reading.surface.request
				: null;
		await this.#waits.until(() => request() !== null, PAGE_MS);
		const shown = request();
		if (shown === null || callAsked(shown) !== approves) return CHANGED;
		return this.#driver.act({ call: shown.call, kind: 'approve', name: shown.name });
	}

	/**
	 * A request the screen moved on from, to `next` where it asks something else: one no answer given
	 * here settled, which the screen left for another reading, was dealt with elsewhere. One whose
	 * answer may have taken effect, one a subagent goes on asking in other words, an Agent gone, or a
	 * stream that ended leaves no line.
	 */
	#left(left: Shown, next: Asked | null, read: boolean): void {
		if (left.answeredWith !== null || left.unsure || !read) return;
		const from = left.asked.subagent;
		const to = next?.subagent ?? null;
		if (from !== null && from.name === to?.name && !(from.whole && to.whole)) return;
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
