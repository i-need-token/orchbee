import type {
	TerminalPresentationId,
	WorkbenchAgentChoices,
	WorkbenchAgentDraft,
	WorkbenchAgentStartProvider,
} from '@orchbee/workbench-client-protocol';

import {
	loadAgentConversationLive,
	type LiveAnswerResult,
	type LiveInterfaceRefusal,
	type LiveRequestCards,
} from '../../agent-conversation-live';
import {
	shellCommandIn,
	type AgentPage,
	type AgentPageStep,
	type PendingRequest,
} from '../../agent-conversation-model';
import type { ConversationStart, PendingAnswer } from '../../agent-conversation-view';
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
 * Agent did not take, or one that was a command, and what the page's box held.
 */
type HandedOver = Pick<
	WorkbenchConversationSessions,
	'handDraft' | 'returnMessage' | 'showFirstCommand'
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

/**
 * How a start ended: its Agent runs, whose conversation or terminal takes over the Panel, or it went
 * back to its draft, and why.
 */
export type WorkbenchAgentStartEnd =
	| { readonly kind: 'running' }
	| { readonly kind: 'back'; readonly reason: WorkbenchAgentStartReturn };

/**
 * Where a start's first message stands: the Agent starting, asking the person something before it
 * takes a message, taking it, or working on it once it took it.
 */
type StartStep = 'asking' | 'starting' | 'taken' | 'taking';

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
	/** Whether a start is under way, with or without a first message. */
	readonly starting: boolean;
	/** What the Agent's screen asks that a card shows while it starts. */
	readonly pending: readonly PendingRequest[];
	/** The page of its own the Agent shows while it starts, as where it is set up first; null for none. */
	readonly agentPage: AgentPage | null;
	/** Whether it shows a screen while it starts that nothing here can read. */
	readonly unread: boolean;
	/** What the terminal showed last before the start went back, until the next start; null for none. */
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
	step: StartStep;
	takenAt: number | null;
	late: boolean;
	/** Ends the wait for the conversation to show: the page says it is late, or it goes. */
	lateTimer: ReturnType<typeof setTimeout> | null;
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
	/** Whether a conversation took over from its page, which then takes what its box writes as it goes. */
	handed: boolean;
	/** Whether the page had the keys as its conversation took over, until the conversation takes them. */
	keys: boolean;
	text: string;
	run: Run | null;
	/** Why a start in its terminal went back, until the page's input box shows again and takes it. */
	returned: WorkbenchAgentStartReturn | null;
	/** Whether the page shows while the Presentation catches up with a start that came back. */
	held: boolean;
	lastShown: ConversationStart['lastShown'];
	view: WorkbenchAgentStartView;
}

/** What the Agent's screen says of a start's first message, read as what comes of it. */
type StartRead =
	| { readonly kind: 'on'; readonly step: Exclude<StartStep, 'taken'> }
	| { readonly kind: 'delivered'; readonly answer: string | null }
	| {
			readonly kind: 'back';
			readonly lastShown: ConversationStart['lastShown'];
			readonly reason: WorkbenchAgentStartReturn;
	  }
	| { readonly kind: 'stays'; readonly refusal: LiveInterfaceRefusal | null };

const NO_CHOICES: WorkbenchAgentChoices = { conversationId: null, mode: null, model: null };
const NO_REQUESTS: readonly PendingRequest[] = [];
const EMPTY: WorkbenchAgentStartView = {
	agentPage: null,
	first: null,
	lastShown: null,
	pending: NO_REQUESTS,
	starting: false,
	unread: false,
};
const STATE_CHANGED: LiveAnswerResult = { kind: 'refused', reason: 'state-changed' };
const RUNNING: WorkbenchAgentStartEnd = { kind: 'running' };
const NOT_TYPING = (): boolean => false;
const STARTING: StartRead = { kind: 'on', step: 'starting' };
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
		case 'starting':
			return STARTING;
		case 'waiting':
			return { kind: 'on', step: 'asking' };
		case 'typing':
			return { kind: 'on', step: 'taking' };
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
 * why, for its page to put the message back in the box. Once the Agent runs, its conversation takes
 * over, with what the person typed on the page meanwhile: given back a first message the Agent did
 * not take, and for one it took, once the conversation holds it, so the message never leaves the
 * page in between. The Agent's conversation is the Panel's from the start, before the Session reports
 * the Agent. Nothing is stored.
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
		} else if (place.handed) {
			// What the box wrote as it went, after the conversation took over, is that conversation's.
			this.#sessions.handDraft(presentationId, text);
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
		const choices = { ...(draft.choices ?? NO_CHOICES), conversationId };
		const started = this.#run(presentationId, { ...draft, choices }, null, null, typing);
		return (
			started?.then((end) => {
				if (end.kind === 'back') void this.#drafts.update(presentationId, draft);
				return end;
			}) ?? null
		);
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
		if (place === undefined || run === null) return;
		this.#giveCommand(presentationId, run, null);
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

	/** Takes, once, why the last start in the draft's terminal went back. */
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

	#place(text: string): Place {
		return {
			agent: null,
			handed: false,
			held: false,
			keys: false,
			lastShown: null,
			returned: null,
			run: null,
			text,
			view: EMPTY,
		};
	}

	#run(
		presentationId: TerminalPresentationId,
		draft: WorkbenchAgentDraft,
		first: WorkbenchAgentFirstMessage | null,
		message: WorkbenchAgentDraftMessage | null,
		typing: () => boolean,
	): Promise<WorkbenchAgentStartEnd> | null {
		let place = this.#places.get(presentationId);
		if (place === undefined) {
			place = this.#place('');
			this.#places.set(presentationId, place);
		}
		if (place.run !== null) return null;
		const begun = place;
		return new Promise((settle) => {
			const run: Run = {
				agent: STARTED_AGENTS.get(draft.providerId) ?? null,
				cards: null,
				command: message?.kind === 'send' && message.text.trimStart().startsWith('/'),
				done: false,
				draft,
				first,
				late: false,
				lateTimer: null,
				settle,
				step: 'starting',
				stop: null,
				takenAt: null,
				typing,
				watch: null,
			};
			begun.run = run;
			begun.agent = run.agent;
			begun.handed = false;
			begun.held = false;
			begun.lastShown = null;
			begun.returned = null;
			this.#update(begun);
			void this.#start(presentationId, begun, run, message);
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
			this.#back(place, run, started.kind === 'gone' ? 'gone' : started.reason, null, false);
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
						{ commands: false, trust: this.#trust },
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
		run.cards?.read(watch.getSnapshot());
		// Once the Agent took the message, only what its screen asks changes until its conversation
		// takes over, which also shows the page a command opened.
		if (run.step === 'taken') {
			this.#cardsChanged(presentationId, place, run);
			return;
		}
		const read = readStart(watch.getStart());
		switch (read.kind) {
			case 'on':
				run.step = read.step;
				this.#update(place);
				return;
			case 'delivered':
				this.#taken(presentationId, place, run, read.answer);
				return;
			case 'back':
				this.#back(place, run, read.reason, read.lastShown, true);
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

	/** Shows what the starting Agent asks now, or has the conversation show the page a command opened. */
	#cardsChanged(presentationId: TerminalPresentationId, place: Place, run: Run): void {
		const opened = run.step === 'taken' && run.command && (run.cards?.page() ?? null) !== null;
		if (opened) this.#handOver(presentationId, place, run);
		else this.#update(place);
	}

	/**
	 * The Agent's conversation takes over from the page: with what the page's box holds, and writes as
	 * it goes, for its own box to show after anything that came back, and with the keys where the
	 * person was typing on the page.
	 */
	#handOver(presentationId: TerminalPresentationId, place: Place, run: Run): void {
		if (place.text !== '') this.#sessions.handDraft(presentationId, place.text);
		place.text = '';
		place.handed = true;
		place.keys = run.typing();
		this.#end(place, run);
	}

	/**
	 * Gives the conversation a first message that the Agent's record holds nothing of: a command it
	 * answered at once, or one for the person's own shell. False for any other.
	 */
	#giveCommand(
		presentationId: TerminalPresentationId,
		{ first }: Run,
		answer: string | null,
	): boolean {
		if (first === null || (answer === null && shellCommandIn(first.text) === null)) return false;
		this.#sessions.showFirstCommand(presentationId, { ...first, answer });
		return true;
	}

	/**
	 * The Agent took the first message, which stays on the page until the conversation it writes holds
	 * it, and the page says so where that takes longer than it usually does. Its record may hold
	 * nothing of a command: the conversation is given one it answered, or that runs in the person's own
	 * shell, and for any other it takes over after a moment all the same.
	 */
	#taken(
		presentationId: TerminalPresentationId,
		place: Place,
		run: Run,
		answer: string | null,
	): void {
		run.step = 'taken';
		run.takenAt = Date.now();
		if (this.#giveCommand(presentationId, run, answer)) {
			this.#handOver(presentationId, place, run);
			return;
		}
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
	 * Presentation is `held` in its terminal until the Session puts the draft back.
	 */
	#back(
		place: Place,
		run: Run,
		reason: WorkbenchAgentStartReturn,
		lastShown: ConversationStart['lastShown'],
		held: boolean,
	): void {
		this.#close(run);
		place.run = null;
		place.agent = null;
		place.held = held;
		place.lastShown = lastShown;
		this.#update(place);
		run.settle({ kind: 'back', reason });
	}

	/** The Agent runs, and its conversation or terminal takes over the Panel. */
	#end(place: Place, run: Run): void {
		this.#close(run);
		place.run = null;
		this.#update(place);
		run.settle(RUNNING);
	}

	#close(run: Run): void {
		run.done = true;
		if (run.lateTimer !== null) clearTimeout(run.lateTimer);
		run.lateTimer = null;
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
			first: firstShown(last.first, run),
			lastShown: place.lastShown,
			pending: run?.cards?.pending() ?? NO_REQUESTS,
			starting: run !== null,
			unread: waits && (run.cards?.unread() ?? false),
		};
		if (
			view.agentPage === last.agentPage &&
			view.first === last.first &&
			view.lastShown === last.lastShown &&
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
