import type {
	TerminalPresentationId,
	WorkbenchAgentChoices,
	WorkbenchAgentDraft,
	WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';

import {
	loadAgentConversationLive,
	type LiveAnswerResult,
	type LiveFirstMessage,
	type LiveInterfaceRefusal,
	type LiveRequestCards,
} from '../../agent-conversation-live';
import {
	joinedTexts,
	shellCommandIn,
	type AgentPage,
	type AgentPageStep,
	type PendingRequest,
} from '../../agent-conversation-model';
import type {
	ConversationHandedBack,
	ConversationStart,
	ConversationViewKeep,
	ConversationViewMemory,
	PendingAnswer,
	UnreadAgentScreen,
} from '../../agent-conversation-view';
import type {
	WorkbenchAgentInterfaces,
	WorkbenchAgentInterfaceWatch,
	WorkbenchAgentStartProgress,
	WorkbenchConversationAgent,
} from '../types/workbench-agent-conversations';
import type {
	WorkbenchAgentDraftMessage,
	WorkbenchAgentDraftNotStarted,
	WorkbenchAgentDrafts,
} from '../types/workbench-agent-start';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchConversationSessions } from './WorkbenchConversationSessions';

type AgentInterfaceAct = NonNullable<WorkbenchAuthority['actOnAgentInterface']>;
/**
 * What the conversation that takes over from a draft's page is given: the first message the running
 * Agent did not take, what it took that its record may not hold, and what the page's box held.
 */
type HandedOver = Pick<
	WorkbenchConversationSessions,
	'exitedAtStart' | 'handDraft' | 'returnMessage' | 'showFirst'
>;

/**
 * Why a start went back to its draft, which its page says as the message goes back in its box:
 * `exited` where the Agent stopped and left its last screen to show, `exited-blank` where it left
 * nothing, as where the person told it to leave the folder it asked to trust; `never-ran` where the
 * shell showed something in place of the Agent, as that it knows no such command, and
 * `never-ran-blank` where it showed nothing.
 */
export type WorkbenchAgentStartReturn =
	| WorkbenchAgentDraftNotStarted
	| 'exited'
	| 'exited-blank'
	| 'gone'
	| 'never-ran'
	| 'never-ran-blank'
	| 'prompt-unconfirmed'
	| 'terminal-too-old'
	| 'unsupported-shell';

/** Why a start is over with its draft back: the person stopped it, or what kept the Agent from it. */
type StartReturned =
	| { readonly kind: 'stopped' }
	| { readonly kind: 'back'; readonly reason: WorkbenchAgentStartReturn };

/**
 * How a start ended: its Agent runs, whose conversation or terminal takes over the Panel, or it went
 * back to its draft, and why.
 */
export type WorkbenchAgentStartEnd = { readonly kind: 'running' } | StartReturned;

/**
 * Where a start's first message stands: the Agent starting, asking the person something before it
 * takes a message, taking it, or working on it once it took it.
 */
type StartStep = 'asking' | 'starting' | 'taken' | 'taking';

/** A message the person sent while the Agent starts, which goes to it once it took the first one. */
interface WorkbenchAgentNextMessage {
	readonly id: string;
	readonly text: string;
	/** Whether it still waits here, where the person can take it back, is on its way, or went. */
	readonly state: 'goes' | 'waits' | 'went';
}

/**
 * What became of such a message: it is out of the page's hands, as the Agent has it or the person took
 * it back, or it goes back in the box, as the start did, or as the Agent refused it.
 */
export type WorkbenchAgentNextEnd =
	| { readonly kind: 'over' }
	| { readonly kind: 'back'; readonly reason: WorkbenchAgentStartReturn }
	| { readonly kind: 'refused'; readonly refusal: LiveInterfaceRefusal };

interface Next extends WorkbenchAgentNextMessage {
	readonly sentAt: number;
	readonly settle: (end: WorkbenchAgentNextEnd) => void;
}

/** The person's first message, which shows on the page at once while its Agent starts. */
export interface WorkbenchAgentFirstMessage {
	readonly sentAt: number;
	readonly text: string;
}

/** What a draft's page shows of its start, the same object until something changes. */
export interface WorkbenchAgentStartView {
	/**
	 * The first message on its way, with where the start stands, until the conversation the Agent
	 * writes holds it; null while none is.
	 */
	readonly first: {
		readonly message: WorkbenchAgentFirstMessage;
		readonly step: StartStep;
		/** When the Agent took the message; null before it did. */
		readonly takenAt: number | null;
		/** Whether the conversation has taken longer than it usually does to show the message. */
		readonly late: boolean;
	} | null;
	/** What the person sent since, in the order it goes to the Agent after the first message. */
	readonly next: readonly WorkbenchAgentNextMessage[];
	/** The texts that come back for the page's box to take, the first that came back first. */
	readonly back: readonly ConversationHandedBack[];
	/** Whether a start is under way, with or without a first message. */
	readonly starting: boolean;
	/** What the Agent's screen asks that a card shows while it starts. */
	readonly pending: readonly PendingRequest[];
	/** The page of its own the Agent shows while it starts, as where it is set up first; null for none. */
	readonly agentPage: AgentPage | null;
	/** What it shows while it starts that nothing here can read; null for nothing. */
	readonly unread: UnreadAgentScreen | null;
	/**
	 * What the terminal shows while the command that starts the Agent runs there without it, or showed
	 * last before the start went back, until the next start; null for none.
	 */
	readonly lastShown: ConversationStart['lastShown'];
}

/**
 * A start under way, until its Agent runs, which for a first message the Agent took is once its
 * conversation holds the message, or it goes back to its draft.
 */
interface Run {
	/** The Agent whose conversation shows once it runs; null for one whose conversations do not. */
	readonly agent: WorkbenchConversationAgent | null;
	/** Whether the first message is one of the Agent's commands, which its record may not hold. */
	readonly command: boolean;
	readonly draft: WorkbenchAgentDraft;
	/**
	 * The first message, as the page shows it; null for a start that leaves its text in the Agent's
	 * input box, and for one that goes to an earlier conversation.
	 */
	readonly first: WorkbenchAgentFirstMessage | null;
	readonly settle: (end: WorkbenchAgentStartEnd) => void;
	/** Whether the person types on the page now, which the conversation that takes over goes on with. */
	readonly typing: () => boolean;
	/** Whether it goes by itself to the conversation its Tab was opened for, with no page meanwhile. */
	readonly opens: boolean;
	step: StartStep;
	takenAt: number | null;
	late: boolean;
	/**
	 * The first message, once the Agent took it, for the conversation that takes over to show unless its
	 * record holds it; null for a command that the Agent's screen showed nothing of.
	 */
	given: LiveFirstMessage | null;
	next: readonly Next[];
	/** Whether what the person sent since goes to the Agent now, one message after another. */
	sends: boolean;
	/** Whether the Agent, or its start, is asked to stop, whose answer can give texts back. */
	stops: boolean;
	/** Tells whoever stopped the start that the Session says what came of it; null for nobody. */
	stopped: (() => void) | null;
	/** Settles once the Session answered the start; null before it was asked. */
	asked: Promise<void> | null;
	/** Whether the conversation takes over as soon as all of that went. */
	goes: boolean;
	/** Ends the wait for the conversation to show: the page says it is late, or it goes. */
	lateTimer: ReturnType<typeof setTimeout> | null;
	/** Whether the Agent's screen was there to read, so that none any more says that the Agent is gone. */
	drew: boolean;
	/** Looks once more whether that screen is gone; null while it is there. */
	goneTimer: ReturnType<typeof setTimeout> | null;
	cards: LiveRequestCards | null;
	watch: WorkbenchAgentInterfaceWatch | null;
	stop: (() => void) | null;
	done: boolean;
}

/** What this window holds of one draft: what its box holds, its start, and what its Agent showed. */
interface Place {
	/**
	 * The Agent its last start ran, until the Session reports it, which says from then on whether its
	 * conversation shows; null for none.
	 */
	agent: WorkbenchConversationAgent | null;
	back: readonly ConversationHandedBack[];
	/**
	 * What goes before what its box writes as it goes, once a conversation took over from its page and
	 * takes that; null before.
	 */
	handed: string | null;
	/** Whether the page had the keys as its conversation took over, until the conversation takes them. */
	keys: boolean;
	text: string;
	run: Run | null;
	/**
	 * The earlier conversation its last start went to and came back from, where its draft no longer
	 * goes by itself; null for none.
	 */
	unopened: string | null;
	/** Why a start the page did not make went back, until its input box shows and takes it. */
	returned: WorkbenchAgentStartReturn | null;
	/** Whether the page shows while the Presentation catches up with a start that came back. */
	held: boolean;
	lastShown: ConversationStart['lastShown'];
	/** What the views of the page remember; null before one showed. */
	remembered: ConversationViewMemory | null;
	view: WorkbenchAgentStartView;
}

/** What the Agent's screen says of a start's first message, read as what comes of it. */
type StartRead =
	| {
			readonly kind: 'on';
			/** What the terminal shows while the command that starts the Agent runs there without it. */
			readonly rows: readonly string[] | null;
			readonly step: Exclude<StartStep, 'taken'>;
	  }
	| { readonly kind: 'delivered'; readonly answer: string | null }
	| { readonly kind: 'stopped' }
	| {
			readonly kind: 'back';
			readonly lastShown: ConversationStart['lastShown'];
			readonly reason: WorkbenchAgentStartReturn;
	  }
	| { readonly kind: 'stays'; readonly refusal: LiveInterfaceRefusal | null };

const NO_CHOICES: WorkbenchAgentChoices = { conversationId: null, mode: null, model: null };
const NO_REQUESTS: readonly PendingRequest[] = [];
const NOTHING_NEXT: readonly Next[] = [];
const NOTHING_BACK: readonly ConversationHandedBack[] = [];
const EMPTY: WorkbenchAgentStartView = {
	agentPage: null,
	back: NOTHING_BACK,
	first: null,
	lastShown: null,
	next: NOTHING_NEXT,
	pending: NO_REQUESTS,
	starting: false,
	unread: null,
};
const DONE: LiveAnswerResult = { kind: 'done' };
const STATE_CHANGED: LiveAnswerResult = { kind: 'refused', reason: 'state-changed' };
const RUNNING: WorkbenchAgentStartEnd = { kind: 'running' };
const STOPPED: StartReturned = { kind: 'stopped' };
const OVER: WorkbenchAgentNextEnd = { kind: 'over' };
const NOT_TYPING = (): boolean => false;
const STARTING: StartRead = { kind: 'on', rows: null, step: 'starting' };
/**
 * How long the conversation of an Agent that took its first message usually takes at most to show
 * it: the Agent writes the message to its record at once, which the Session finds again within a
 * second or so.
 */
const LOCATE_MS = 5_000;
/**
 * How long the page waits for what the Agent's record may not hold, a first message that was one of
 * its commands, or may not show at once, the earlier conversation it goes to, before the conversation
 * takes over all the same.
 */
const RECORD_MS = 1_500;
/** How long the screen of an Agent that took its first message is gone before the Agent counts as exited. */
const GONE_MS = 1_000;
/** The Agents whose conversations show, by the Agent a draft starts, working as they start. */
const STARTED_AGENTS = new Map<WorkbenchAgentStartProvider, WorkbenchConversationAgent>([
	['antigravity', { provider: 'antigravity', state: 'working' }],
	['claude-code', { provider: 'claude-code', state: 'working' }],
	['codex', { provider: 'codex', state: 'working' }],
]);

/**
 * What comes of a start by how its first message stands: the Agent never ran, so the start went back
 * to its draft; or it runs, and took the message, may have, or did not, and why.
 */
function readStart(start: WorkbenchAgentStartProgress | null): StartRead {
	switch (start?.state) {
		case undefined:
			return STARTING;
		case 'starting':
			return { kind: 'on', rows: start.rows, step: 'starting' };
		case 'waiting':
			return { kind: 'on', rows: null, step: 'asking' };
		case 'typing':
			return { kind: 'on', rows: null, step: 'taking' };
		case 'delivered':
			return { answer: start.answer, kind: 'delivered' };
		case 'unsure':
			return { kind: 'stays', refusal: null };
		case 'failed':
			switch (start.reason) {
				case 'exited':
					return start.rows === null
						? { kind: 'back', lastShown: null, reason: 'exited-blank' }
						: { kind: 'back', lastShown: { ran: true, rows: start.rows }, reason: 'exited' };
				case 'not-found':
					return start.rows === null
						? { kind: 'back', lastShown: null, reason: 'never-ran-blank' }
						: { kind: 'back', lastShown: { ran: false, rows: start.rows }, reason: 'never-ran' };
				case 'prompt-unconfirmed':
				case 'terminal-too-old':
				case 'unsupported-shell':
					return { kind: 'back', lastShown: null, reason: start.reason };
				case 'stopped':
					return { kind: 'stopped' };
				case 'draft-present':
				case 'not-delivered':
				case 'person-typed':
				case 'state-changed':
				case 'unsupported':
					return { kind: 'stays', refusal: start.reason };
				case null:
					return { kind: 'stays', refusal: null };
			}
	}
}

/** What the terminal shows before the Agent came, `last` itself while that is the same. */
function shownBefore(
	last: ConversationStart['lastShown'],
	rows: readonly string[] | null,
): ConversationStart['lastShown'] {
	if (rows === null) return null;
	const same =
		last?.ran === false &&
		last.rows.length === rows.length &&
		last.rows.every((row, index) => row === rows[index]);
	return same ? last : { ran: false, rows };
}

/** The first message sent since the start that still waits to go to the Agent. */
function waitingIn({ next }: Run): Next | undefined {
	return next.find(({ state }) => state === 'waits');
}

/**
 * What of `next` the Agent gives back as `displaced`: what waited in its queue, all of that as one, and
 * for each other text the last message sent that reads so.
 */
function cameOut(next: readonly Next[], displaced: readonly string[]): readonly Next[] {
	const went = next.filter(({ state }) => state === 'went');
	const texts = displaced.map(bare);
	const from = went.findIndex((_, index) => texts.includes(bare(joined(went.slice(index)))));
	const out = from === -1 ? [] : went.slice(from);
	if (out.length > 0) texts.splice(texts.indexOf(bare(joined(out))), 1);
	const sent = next.filter(({ state }) => state !== 'waits').reverse();
	for (const text of texts) {
		const one = sent.find((message) => !out.includes(message) && bare(message.text) === text);
		if (one !== undefined) out.push(one);
	}
	return out;
}

/** `text` for the page's box to take, which the person `asked` for or not. */
function cameBack(text: string, asked = false): ConversationHandedBack {
	return { asked, id: globalThis.crypto.randomUUID(), text };
}

/** `text` without its white space, which the Agent's screen may draw otherwise. */
function bare(text: string): string {
	return text.replace(/\s+/gu, '');
}

/** The texts as one for an input box, in their order. */
function joined(texts: readonly { readonly text: string }[]): string {
	return texts.reduce((all, { text }) => joinedTexts(all, text), '');
}

/** The first message of a run as its page shows it, `last` itself while none of it changed. */
function firstShown(
	last: WorkbenchAgentStartView['first'],
	run: Run | null,
): WorkbenchAgentStartView['first'] {
	if (run === null || run.first === null) return null;
	if (
		last?.message === run.first &&
		last.step === run.step &&
		last.takenAt === run.takenAt &&
		last.late === run.late
	) {
		return last;
	}
	return { late: run.late, message: run.first, step: run.step, takenAt: run.takenAt };
}

/**
 * The starts of the drafts in this window's Panels: what each draft's input box holds, which never
 * leaves the window, and each start until its Agent runs. A start that goes back to its draft says
 * why, for its page to put the message back in the box; one that the person stops goes back with all
 * they sent. Once the Agent runs, its conversation takes over, with what the person typed on the page
 * meanwhile: given back a first message the Agent did not take, and for one it took, once the
 * conversation holds it, so the message never leaves the page in between. The Agent's conversation is
 * the Panel's from the start, before the Session reports the Agent. Nothing is stored.
 */
export class WorkbenchAgentStarts {
	readonly #act: AgentInterfaceAct | undefined;
	readonly #drafts: WorkbenchAgentDrafts;
	readonly #interfaces: WorkbenchAgentInterfaces | undefined;
	readonly #listeners = new Set<() => void>();
	readonly #places = new Map<TerminalPresentationId, Place>();
	readonly #sessions: HandedOver;
	readonly #trust: boolean;
	#version = 0;

	/**
	 * `drafts` changes and starts the drafts; `interfaces` tells how each first message goes, and `act`
	 * answers what the Agent's screen asks meanwhile, its folder's trust where `trust` says the Session
	 * takes that answer.
	 */
	constructor(
		drafts: WorkbenchAgentDrafts,
		sessions: HandedOver,
		interfaces: WorkbenchAgentInterfaces | undefined,
		act: AgentInterfaceAct | undefined,
		trust: boolean,
	) {
		this.#act = act;
		this.#drafts = drafts;
		this.#interfaces = interfaces;
		this.#sessions = sessions;
		this.#trust = trust;
	}

	/** Changes with everything a page shows. */
	readonly getSnapshot = (): number => this.#version;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Changes a draft's Agent, folder or choices. */
	update(
		presentationId: TerminalPresentationId,
		draft: WorkbenchAgentDraft,
	): ReturnType<WorkbenchAgentDrafts['update']> {
		return this.#drafts.update(presentationId, draft);
	}

	/** Whether the Panel of `presentationId` shows its draft's page though it holds no draft now. */
	shows(presentationId: TerminalPresentationId): boolean {
		const place = this.#places.get(presentationId);
		return place !== undefined && (place.run !== null || place.held);
	}

	view(presentationId: TerminalPresentationId): WorkbenchAgentStartView {
		return this.#places.get(presentationId)?.view ?? EMPTY;
	}

	/** Where the views of the page keep what they remember, as while the person is in another Tab. */
	keep(presentationId: TerminalPresentationId): ConversationViewKeep {
		return {
			remembered: (make) => {
				const place = this.#placeOf(presentationId);
				place.remembered ??= make();
				return place.remembered;
			},
		};
	}

	/**
	 * Whether the Tab was opened for the earlier conversation its `draft` names, and goes there by
	 * itself: until a start came back from there, nothing asks the person for a first message.
	 */
	opens(presentationId: TerminalPresentationId, draft: WorkbenchAgentDraft | null): boolean {
		const place = this.#places.get(presentationId);
		if (place !== undefined && place.run !== null) return place.run.opens;
		const conversationId = draft?.choices?.conversationId ?? null;
		return conversationId !== null && place?.unopened !== conversationId;
	}

	/** Whether the last start went to an earlier conversation and came back from there. */
	cameBackFromConversation(presentationId: TerminalPresentationId): boolean {
		return (this.#places.get(presentationId)?.unopened ?? null) !== null;
	}

	/** The draft of the start under way, which the page shows while the Presentation holds none. */
	draftOf(presentationId: TerminalPresentationId): WorkbenchAgentDraft | null {
		return this.#places.get(presentationId)?.run?.draft ?? null;
	}

	/**
	 * The Agent a start runs in the terminal of `presentationId`, from the start until the Session
	 * reports it, working; undefined for none.
	 */
	agentOf(presentationId: TerminalPresentationId): WorkbenchConversationAgent | undefined {
		const place = this.#places.get(presentationId);
		return place?.run?.agent ?? place?.agent ?? undefined;
	}

	/** Forgets, quietly, the Agents of starts that the Session now reports among those `running`. */
	retain(running: ReadonlyMap<string, unknown>): void {
		for (const [presentationId, place] of this.#places) {
			if (place.agent !== null && running.has(presentationId)) place.agent = null;
		}
	}

	/** The Presentation holds its draft again, which its page shows by itself. */
	sawDraft(presentationId: TerminalPresentationId): void {
		const place = this.#places.get(presentationId);
		if (place?.held !== true) return;
		place.held = false;
		this.#changed();
	}

	readText(presentationId: TerminalPresentationId): string {
		return this.#places.get(presentationId)?.text ?? '';
	}

	writeText(presentationId: TerminalPresentationId, text: string): void {
		const place = this.#places.get(presentationId);
		if (place === undefined) {
			if (text !== '') this.#places.set(presentationId, this.#place(text));
		} else if (place.handed !== null) {
			// What the box wrote as it went, after the conversation took over, is that conversation's.
			this.#sessions.handDraft(presentationId, joinedTexts(place.handed, text));
		} else {
			place.text = text;
		}
	}

	/**
	 * Starts the draft with the person's first message, which the page shows at once, and which leaves
	 * the box empty, as sending does; null where a start is under way already. `typing` says whether
	 * the person types on the page, which the conversation that takes over from it then goes on with.
	 */
	send(
		presentationId: TerminalPresentationId,
		draft: WorkbenchAgentDraft,
		first: WorkbenchAgentFirstMessage,
		typing: () => boolean,
	): Promise<WorkbenchAgentStartEnd> | null {
		const started = this.#run(
			presentationId,
			draft,
			first,
			{ kind: 'send', text: first.text },
			typing,
		);
		// What the box wrote as the person typed the message went with it, not into the next box.
		const place = this.#places.get(presentationId);
		if (started !== null && place !== undefined) place.text = '';
		return started;
	}

	/**
	 * Sends a message, named `id`, while the Agent starts with a first one, which leaves the box empty
	 * too: it waits on the page until the Agent took the first message and then goes to it, whether or
	 * not the page still shows, before its conversation takes over. Null where no such start is under
	 * way.
	 */
	sendNext(
		presentationId: TerminalPresentationId,
		id: string,
		text: string,
	): Promise<WorkbenchAgentNextEnd> | null {
		const place = this.#places.get(presentationId);
		const run = place?.run ?? null;
		if (place === undefined || run === null || run.first === null || this.#act === undefined) {
			return null;
		}
		return new Promise((settle) => {
			run.next = [...run.next, { id, sentAt: Date.now(), settle, state: 'waits', text }];
			place.text = '';
			this.#update(place);
			if (run.step === 'taken') void this.#sendWaiting(presentationId, place, run);
		});
	}

	/**
	 * Takes the message `id` back before it goes to the Agent, its text for the box again where the
	 * person wants to `edit` it; false for one that is on its way or went.
	 */
	takeNext(presentationId: TerminalPresentationId, id: string, edit: boolean): boolean {
		const place = this.#places.get(presentationId);
		const run = place?.run ?? null;
		const message = run?.next.find((one) => one.id === id);
		if (place === undefined || run === null || message?.state !== 'waits') return false;
		run.next = run.next.filter((one) => one !== message);
		if (edit) place.back = [...place.back, { asked: true, id, text: message.text }];
		this.#update(place);
		message.settle(OVER);
		return true;
	}

	/**
	 * Stops the start under way, which then goes back to its draft with all the person sent for the
	 * page's box; or, once the Agent took the first message, its turn, which gives back what the
	 * person sent since and the Agent has yet to begin. Done once the Session says so.
	 */
	async stop(presentationId: TerminalPresentationId): Promise<LiveAnswerResult> {
		const place = this.#places.get(presentationId);
		const run = place?.run ?? null;
		const act = this.#act;
		if (place === undefined || run === null || act === undefined) return STATE_CHANGED;
		// Before the Session answered the start, there is no terminal to stop it in.
		await run.asked;
		if (run.done) return DONE;
		if (run.step === 'taken') this.#askBack(place, run);
		run.stops = true;
		const { displaced, outcome } = await act(presentationId, { kind: 'stop' }, []);
		run.stops = false;
		if (run.done) return DONE;
		if (displaced.length > 0) {
			const back = cameOut(run.next, displaced);
			run.next = run.next.filter((one) => !back.includes(one));
			place.back = [...place.back, cameBack(joined(displaced.map((text) => ({ text }))), true)];
		}
		if (run.goes) this.#handOver(presentationId, place, run);
		else this.#update(place);
		if (outcome.kind === 'refused') return outcome;
		// The start is over only once the Session says that it went back, or that the Agent had taken
		// the message by then.
		if (outcome.kind === 'confirmed' && run.step !== 'taken' && !run.done) {
			await new Promise<void>((resolve) => {
				run.stopped = resolve;
			});
		}
		return DONE;
	}

	/** The page's box has the text with this id that came back. */
	takeBack(presentationId: TerminalPresentationId, id: string): void {
		const place = this.#places.get(presentationId);
		if (place === undefined) return;
		place.back = place.back.filter((one) => one.id !== id);
		this.#update(place);
	}

	/**
	 * Starts the draft in the Agent's earlier conversation `conversationId`, which takes over from the
	 * page as soon as it shows, while its Agent starts; null where a start is under way already. One
	 * that never ran leaves the draft without that conversation.
	 */
	resume(
		presentationId: TerminalPresentationId,
		draft: WorkbenchAgentDraft,
		conversationId: string,
		typing: () => boolean,
	): Promise<WorkbenchAgentStartEnd> | null {
		return this.#goTo(presentationId, draft, conversationId, typing, false);
	}

	/**
	 * Goes to the earlier conversation the draft names, for which its Tab was opened; null where the
	 * draft does not go there by itself. One that never ran leaves the draft without that conversation,
	 * with why for the page's box to say once it shows.
	 */
	open(
		presentationId: TerminalPresentationId,
		draft: WorkbenchAgentDraft,
		typing: () => boolean,
	): Promise<WorkbenchAgentStartEnd> | null {
		const choices = draft.choices ?? NO_CHOICES;
		const { conversationId } = choices;
		if (conversationId === null || !this.opens(presentationId, draft)) return null;
		const rest = { ...draft, choices: { ...choices, conversationId: null } };
		return this.#goTo(presentationId, rest, conversationId, typing, true);
	}

	/**
	 * Starts the draft with what its box holds left in the Agent's input box, for its terminal to show
	 * instead; null where a start is under way already. One that goes back keeps the text in the box,
	 * with why for the box to say once it shows again.
	 */
	startInTerminal(
		presentationId: TerminalPresentationId,
		draft: WorkbenchAgentDraft,
	): Promise<WorkbenchAgentStartEnd> | null {
		const text = this.readText(presentationId);
		const started = this.#run(
			presentationId,
			draft,
			null,
			text.trim() === '' ? null : { kind: 'draft', text },
			NOT_TYPING,
		);
		return (
			started?.then((end) => {
				const place = this.#places.get(presentationId);
				if (place === undefined) return end;
				if (end.kind === 'back') place.returned = end.reason;
				else place.text = '';
				return end;
			}) ?? null
		);
	}

	/**
	 * The conversation of the Agent that started holds the first message, or is the earlier one it goes
	 * to, and takes over from the page.
	 */
	handOver(presentationId: TerminalPresentationId): void {
		const place = this.#places.get(presentationId);
		const run = place?.run ?? null;
		if (place === undefined || run === null || run.goes) return;
		// The conversation can say that the Agent took the first message before its screen does.
		if (run.first !== null) {
			this.#noteFirst(run, null);
			run.step = 'taken';
			run.takenAt ??= Date.now();
			void this.#sendWaiting(presentationId, place, run);
		}
		this.#handOver(presentationId, place, run);
	}

	/** Takes, once, whether the page had the keys as the conversation took over from it. */
	takeKeys(presentationId: TerminalPresentationId): boolean {
		const place = this.#places.get(presentationId);
		if (place === undefined) return false;
		const { keys } = place;
		place.keys = false;
		return keys;
	}

	/** Takes, once, why the last start that the page did not make went back. */
	takeReturned(presentationId: TerminalPresentationId): WorkbenchAgentStartReturn | null {
		const place = this.#places.get(presentationId);
		if (place === undefined) return null;
		const { returned } = place;
		place.returned = null;
		return returned;
	}

	answer(presentationId: TerminalPresentationId, answer: PendingAnswer): Promise<LiveAnswerResult> {
		const cards = this.#places.get(presentationId)?.run?.cards;
		return cards?.answer(answer) ?? Promise.resolve(STATE_CHANGED);
	}

	dismiss(presentationId: TerminalPresentationId, requestId: string): Promise<LiveAnswerResult> {
		const cards = this.#places.get(presentationId)?.run?.cards;
		return cards?.dismiss(requestId) ?? Promise.resolve(STATE_CHANGED);
	}

	/** Does on the page the Agent shows while it starts what the person does on its card. */
	actOnPage(
		presentationId: TerminalPresentationId,
		step: AgentPageStep,
	): Promise<LiveAnswerResult> {
		const cards = this.#places.get(presentationId)?.run?.cards;
		return cards?.actOnPage(step) ?? Promise.resolve(STATE_CHANGED);
	}

	dispose(): void {
		for (const place of this.#places.values()) {
			if (place.run !== null) this.#close(place.run);
		}
		this.#places.clear();
		this.#listeners.clear();
	}

	#placeOf(presentationId: TerminalPresentationId): Place {
		const place = this.#places.get(presentationId) ?? this.#place('');
		this.#places.set(presentationId, place);
		return place;
	}

	#place(text: string): Place {
		return {
			agent: null,
			back: NOTHING_BACK,
			handed: null,
			held: false,
			keys: false,
			lastShown: null,
			remembered: null,
			returned: null,
			run: null,
			text,
			unopened: null,
			view: EMPTY,
		};
	}

	/** Starts `draft` in its Agent's conversation `conversationId`, and takes that out where it fails. */
	#goTo(
		presentationId: TerminalPresentationId,
		draft: WorkbenchAgentDraft,
		conversationId: string,
		typing: () => boolean,
		opens: boolean,
	): Promise<WorkbenchAgentStartEnd> | null {
		const choices = { ...(draft.choices ?? NO_CHOICES), conversationId };
		const started = this.#run(presentationId, { ...draft, choices }, null, null, typing, opens);
		return (
			started?.then((end) => {
				if (end.kind === 'back') void this.#drafts.update(presentationId, draft);
				return end;
			}) ?? null
		);
	}

	#run(
		presentationId: TerminalPresentationId,
		draft: WorkbenchAgentDraft,
		first: WorkbenchAgentFirstMessage | null,
		message: WorkbenchAgentDraftMessage | null,
		typing: () => boolean,
		opens = false,
	): Promise<WorkbenchAgentStartEnd> | null {
		const begun = this.#placeOf(presentationId);
		if (begun.run !== null) return null;
		return new Promise((settle) => {
			const run: Run = {
				agent: STARTED_AGENTS.get(draft.providerId) ?? null,
				asked: null,
				cards: null,
				command: message?.kind === 'send' && message.text.trimStart().startsWith('/'),
				done: false,
				draft,
				drew: false,
				first,
				given: null,
				goes: false,
				goneTimer: null,
				late: false,
				lateTimer: null,
				next: NOTHING_NEXT,
				opens,
				sends: false,
				settle,
				step: 'starting',
				stop: null,
				stopped: null,
				stops: false,
				takenAt: null,
				typing,
				watch: null,
			};
			begun.run = run;
			begun.agent = run.agent;
			begun.handed = null;
			begun.held = false;
			begun.lastShown = null;
			begun.returned = null;
			begun.unopened = null;
			this.#update(begun);
			run.asked = this.#start(presentationId, begun, run, message);
		});
	}

	async #start(
		presentationId: TerminalPresentationId,
		place: Place,
		run: Run,
		message: WorkbenchAgentDraftMessage | null,
	): Promise<void> {
		let started;
		try {
			started = await this.#drafts.start(presentationId, run.draft, message);
		} catch {
			started = { kind: 'not-started', reason: 'unknown' } as const;
		}
		if (run.done) return;
		if (started.kind !== 'started') {
			// The Presentation kept its draft, or no longer has one.
			const reason = started.kind === 'gone' ? 'gone' : started.reason;
			this.#back(place, run, { kind: 'back', reason }, null, false);
		} else if (message?.kind === 'send' && this.#interfaces !== undefined) {
			this.#follow(presentationId, place, run, this.#interfaces);
		} else if ((run.draft.choices?.conversationId ?? null) !== null) {
			run.lateTimer = setTimeout(() => this.#handOver(presentationId, place, run), RECORD_MS);
		} else {
			this.#end(place, run);
		}
	}

	#follow(
		presentationId: TerminalPresentationId,
		place: Place,
		run: Run,
		interfaces: WorkbenchAgentInterfaces,
	): void {
		const watch = interfaces.watch(presentationId);
		run.watch = watch;
		run.stop = watch.subscribe(() => this.#read(presentationId, place, run));
		const act = this.#act;
		if (act !== undefined) {
			loadAgentConversationLive().then(
				(module) => {
					if (run.done) return;
					const cards = module.openRequestCards(
						(intent, known) => act(presentationId, intent, known),
						() => {
							if (!run.done) this.#cardsChanged(presentationId, place, run);
						},
						{ commands: false, controlC: false, trust: this.#trust },
					);
					run.cards = cards;
					cards.read(watch.getSnapshot());
					this.#update(place);
				},
				// Its page is in the same chunk, so that nothing shows without it.
				() => undefined,
			);
		}
		this.#read(presentationId, place, run);
	}

	#read(presentationId: TerminalPresentationId, place: Place, run: Run): void {
		const watch = run.watch;
		if (run.done || watch === null) return;
		const reading = watch.getSnapshot();
		run.cards?.read(reading);
		if (reading.kind === 'read' || reading.kind === 'unknown') run.drew = true;
		// Once the Agent took the message, only what its screen asks changes until its conversation
		// takes over, which also shows the page a command opened, unless the Agent exits before that.
		if (run.step === 'taken') {
			if (run.drew && reading.kind === 'none') this.#lookForExit(presentationId, place, run);
			if (!this.#handOverFailed(presentationId, place, run)) {
				this.#cardsChanged(presentationId, place, run);
			}
			return;
		}
		const read = readStart(watch.getStart());
		switch (read.kind) {
			case 'on':
				run.step = read.step;
				place.lastShown = shownBefore(place.lastShown, read.rows);
				this.#update(place);
				return;
			case 'delivered':
				this.#taken(presentationId, place, run, read.answer);
				return;
			case 'back':
				this.#back(place, run, { kind: 'back', reason: read.reason }, read.lastShown, true);
				return;
			case 'stopped':
				this.#back(place, run, STOPPED, null, true);
				return;
			case 'stays':
				// The conversation that takes over gives the message back as it says.
				if (run.first !== null) {
					this.#sessions.returnMessage(presentationId, {
						refusal: read.refusal,
						text: run.first.text,
					});
				}
				this.#handOver(presentationId, place, run);
		}
	}

	/**
	 * Once the screen of an Agent that took the first message stays gone, so is the Agent, though its
	 * conversation never held the message: that takes over from the page all the same, says so, and
	 * gives the message back as one that may have gone, with all the person sent since.
	 */
	#lookForExit(presentationId: TerminalPresentationId, place: Place, run: Run): void {
		run.goneTimer ??= setTimeout(() => {
			run.goneTimer = null;
			if (run.first === null || run.watch?.getSnapshot().kind !== 'none') return;
			place.agent = null;
			const text = joined([run.first, ...run.next]);
			this.#settleNext(run, OVER);
			run.next = NOTHING_NEXT;
			run.given = null;
			this.#sessions.exitedAtStart(presentationId, { refusal: null, text });
			this.#handOver(presentationId, place, run);
		}, GONE_MS);
	}

	/**
	 * An error ended the turn of the first message before the conversation held that, which the Agent's
	 * record may never do: the conversation takes over from the page all the same, with the message and
	 * the error. False while the Agent's screen says of none.
	 */
	#handOverFailed(presentationId: TerminalPresentationId, place: Place, run: Run): boolean {
		const reading = run.watch?.getSnapshot();
		if (run.first === null || run.goes || reading?.kind !== 'read') return false;
		const ended = reading.surface.kind === 'main' ? reading.surface.ended : null;
		if (ended?.kind !== 'failed') return false;
		run.given = { ...run.first, answer: null, error: ended.text };
		this.#handOver(presentationId, place, run);
		return true;
	}

	/** Shows what the starting Agent asks now, or has the conversation show the page a command opened. */
	#cardsChanged(presentationId: TerminalPresentationId, place: Place, run: Run): void {
		const opened = run.step === 'taken' && run.command && (run.cards?.page() ?? null) !== null;
		if (opened) this.#handOver(presentationId, place, run);
		else this.#update(place);
	}

	/**
	 * Sends the Agent, once it took the first message, what the person sent since, one after another.
	 * One that does not go for certain ends that: it comes back, with what waits after it, in the
	 * page's box, or in the conversation's where that takes over from the page or has to say that it
	 * may have gone all the same.
	 */
	async #sendWaiting(
		presentationId: TerminalPresentationId,
		place: Place,
		run: Run,
	): Promise<void> {
		const act = this.#act;
		if (act === undefined || run.sends || waitingIn(run) === undefined) return;
		run.sends = true;
		for (let next = waitingIn(run); next !== undefined; next = waitingIn(run)) {
			const { id, text } = next;
			run.next = run.next.map((one) => (one.id === id ? { ...one, state: 'goes' } : one));
			this.#update(place);
			const { displaced, outcome } = await act(presentationId, { kind: 'send', text }, []);
			if (run.done) return;
			// What stood in the Agent's own box had to make room, and is the person's all the same.
			const left = displaced.filter((one) => one !== text);
			if (left.length > 0) place.back = [...place.back, ...left.map((one) => cameBack(one))];
			if (outcome.kind === 'confirmed') {
				run.next = run.next.map((one) => (one.id === id ? { ...one, state: 'went' } : one));
				next.settle(OVER);
				continue;
			}
			if (outcome.kind === 'refused' && !run.goes) {
				this.#settleNext(run, { kind: 'refused', refusal: outcome.reason });
				break;
			}
			const refusal = outcome.kind === 'refused' ? outcome.reason : null;
			this.#sessions.returnMessage(presentationId, { refusal, text });
			const after = run.next.filter(({ state }) => state === 'waits');
			if (after.length > 0) {
				place.back = [...place.back, ...after.map((one) => cameBack(one.text))];
			}
			this.#settleNext(run, OVER);
			break;
		}
		run.sends = false;
		if (run.goes) this.#handOver(presentationId, place, run);
		else this.#update(place);
	}

	/** Gives the person what they sent since that still waits here back for the page's box, as one text. */
	#askBack(place: Place, run: Run): void {
		const waits = run.next.filter(({ state }) => state === 'waits');
		if (waits.length === 0) return;
		run.next = run.next.filter(({ state }) => state !== 'waits');
		place.back = [...place.back, cameBack(joined(waits), true)];
		this.#update(place);
		for (const { settle } of waits) settle(OVER);
	}

	/**
	 * Lets go of all that did not go to the Agent, the last one first, as each goes back before what
	 * the box holds.
	 */
	#settleNext(run: Run, end: WorkbenchAgentNextEnd): void {
		const left = run.next.filter(({ state }) => state !== 'went');
		run.next = run.next.filter(({ state }) => state === 'went');
		for (const { settle } of left.reverse()) settle(end);
	}

	/**
	 * The Agent's conversation takes over from the page: with what the page's box holds, and writes as
	 * it goes, for its own box to show after anything that came back, and with the keys where the
	 * person was typing on the page. What the person sent since goes to the Agent first, where that took
	 * the first message, and to the conversation with that, as the Agent's record may not hold it; else
	 * it goes into the box with the rest. Where the person stopped the Agent, what that gives back comes
	 * first too.
	 */
	#handOver(presentationId: TerminalPresentationId, place: Place, run: Run): void {
		const left = run.next.filter(({ state }) => state !== 'went');
		if (run.step === 'taken' && (left.length > 0 || run.stops)) {
			run.goes = true;
			this.#endWait(run);
			return;
		}
		const went = run.next.flatMap(({ sentAt, state, text }) =>
			state === 'went' ? [{ answer: null, error: null, sentAt, text }] : [],
		);
		const taken = run.given === null ? went : [run.given, ...went];
		if (taken.length > 0) this.#sessions.showFirst(presentationId, taken);
		// What came back while the page did not show is in none of its boxes yet.
		const missed = place.remembered?.outbox.takeWaiting() ?? '';
		place.handed = joinedTexts(missed, joined([...place.back, ...left]));
		const text = joinedTexts(place.handed, place.text);
		if (text !== '') this.#sessions.handDraft(presentationId, text);
		place.back = NOTHING_BACK;
		place.text = '';
		place.keys = run.typing();
		this.#settleNext(run, OVER);
		this.#end(place, run);
	}

	/**
	 * Notes the first message for the conversation. True where the Agent's record holds nothing of it: a
	 * command it answered at once, or one for the person's own shell.
	 */
	#noteFirst(run: Run, answer: string | null): boolean {
		const { command, first } = run;
		if (first === null) return false;
		const printed = answer !== null || shellCommandIn(first.text) !== null;
		if (printed || !command) run.given ??= { ...first, answer, error: null };
		return printed;
	}

	/**
	 * The Agent took the first message, which stays on the page until the conversation it writes holds
	 * it, or its turn failed, and the page says so where that takes longer than it usually does. Its
	 * record may hold nothing of a command: the conversation is given one it answered, or that runs in
	 * the person's own shell, and for any other it takes over after a moment all the same.
	 */
	#taken(
		presentationId: TerminalPresentationId,
		place: Place,
		run: Run,
		answer: string | null,
	): void {
		run.step = 'taken';
		run.takenAt = Date.now();
		place.lastShown = null;
		run.stopped?.();
		void this.#sendWaiting(presentationId, place, run);
		if (this.#noteFirst(run, answer)) {
			this.#handOver(presentationId, place, run);
			return;
		}
		if (this.#handOverFailed(presentationId, place, run)) return;
		run.lateTimer = setTimeout(
			() => {
				run.lateTimer = null;
				if (run.done) return;
				if (run.command) {
					this.#handOver(presentationId, place, run);
					return;
				}
				run.late = true;
				this.#update(place);
			},
			run.command ? RECORD_MS : LOCATE_MS,
		);
		this.#update(place);
	}

	/**
	 * The Agent never ran: the draft stands again, and its page says why, shown meanwhile where the
	 * Presentation is `held` in its terminal until the Session puts the draft back. A person who
	 * stopped the start has all they sent back as one text.
	 */
	#back(
		place: Place,
		run: Run,
		end: StartReturned,
		lastShown: ConversationStart['lastShown'],
		held: boolean,
	): void {
		const stopped = end.kind === 'stopped';
		if (stopped && run.first !== null) {
			place.back = [...place.back, cameBack(joined([run.first, ...run.next]), true)];
		}
		this.#close(run);
		place.run = null;
		place.agent = null;
		place.held = held;
		place.lastShown = lastShown;
		place.unopened = run.draft.choices?.conversationId ?? null;
		if (run.opens && end.kind === 'back') place.returned = end.reason;
		// The first message goes back in the box after those sent since, and so before them.
		this.#settleNext(run, stopped ? OVER : end);
		this.#update(place);
		run.settle(end);
	}

	/** The Agent runs, or did until just now, and its conversation or terminal takes over the Panel. */
	#end(place: Place, run: Run): void {
		this.#close(run);
		place.run = null;
		place.lastShown = null;
		this.#update(place);
		run.settle(RUNNING);
	}

	#endWait(run: Run): void {
		if (run.lateTimer !== null) clearTimeout(run.lateTimer);
		run.lateTimer = null;
	}

	#close(run: Run): void {
		run.done = true;
		this.#endWait(run);
		if (run.goneTimer !== null) clearTimeout(run.goneTimer);
		run.stopped?.();
		run.stop?.();
		run.watch?.close();
		run.cards?.dispose();
		run.stop = null;
		run.watch = null;
		run.cards = null;
	}

	#update(place: Place): void {
		const { run } = place;
		const last = place.view;
		// Until the start waits for a person, the Session goes on from some pages by itself, and what
		// the Agent draws reads as nothing here for a while.
		const waits = run?.step === 'asking' || run?.step === 'taken';
		const view: WorkbenchAgentStartView = {
			agentPage: waits ? (run.cards?.page() ?? null) : null,
			back: place.back,
			first: firstShown(last.first, run),
			lastShown: place.lastShown,
			next: run?.next ?? NOTHING_NEXT,
			pending: run?.cards?.pending() ?? NO_REQUESTS,
			starting: run !== null,
			unread: waits ? (run.cards?.unread() ?? null) : null,
		};
		if (
			view.agentPage === last.agentPage &&
			view.back === last.back &&
			view.first === last.first &&
			view.lastShown === last.lastShown &&
			view.next === last.next &&
			view.pending === last.pending &&
			view.starting === last.starting &&
			view.unread === last.unread
		) {
			return;
		}
		place.view = view;
		this.#changed();
	}

	#changed(): void {
		this.#version += 1;
		for (const listener of this.#listeners) listener();
	}
}
