import type {
	TerminalPresentationId,
	WorkbenchAgentDraft,
} from '@orchbee/workbench-client-protocol';

import {
	loadAgentConversationLive,
	type LiveAnswerResult,
	type LiveInterfaceRefusal,
	type LiveRequestCards,
} from '../../agent-conversation-live';
import type { PendingRequest } from '../../agent-conversation-model';
import type { PendingAnswer } from '../../agent-conversation-view';
import type {
	WorkbenchAgentInterfaces,
	WorkbenchAgentInterfaceWatch,
	WorkbenchAgentStartProgress,
} from '../types/workbench-agent-conversations';
import type {
	WorkbenchAgentDraftMessage,
	WorkbenchAgentDraftNotStarted,
	WorkbenchAgentDrafts,
} from '../types/workbench-agent-start';
import type { WorkbenchAuthority } from '../types/workbench-authority';
import type { WorkbenchConversationSessions } from './WorkbenchConversationSessions';

type AgentInterfaceAct = NonNullable<WorkbenchAuthority['actOnAgentInterface']>;
/** Where a first message the running Agent did not take goes, for its conversation to give back. */
type ReturnedMessages = Pick<WorkbenchConversationSessions, 'returnMessage'>;

/** Why a start went back to its draft, which its page says as the message goes back in its box. */
export type WorkbenchAgentStartReturn =
	| WorkbenchAgentDraftNotStarted
	| 'exited'
	| 'gone'
	| 'not-found'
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

/** The person's first message, which shows on the page at once while its Agent starts. */
export interface WorkbenchAgentFirstMessage {
	readonly sentAt: number;
	readonly text: string;
}

/** What a draft's page shows of its start, the same object until something changes. */
export interface WorkbenchAgentStartView {
	/** The first message on its way, with where the start stands; null while none is. */
	readonly first: {
		readonly message: WorkbenchAgentFirstMessage;
		readonly step: 'asking' | 'starting' | 'taking';
	} | null;
	/** Whether a start is under way, with or without a first message. */
	readonly starting: boolean;
	/** What the Agent's screen asks that a card shows while it starts. */
	readonly pending: readonly PendingRequest[];
	/** Whether the screen asks something no card shows, which the page shows of the Agent itself. */
	readonly asksAside: boolean;
	/** What the Agent showed last before it stopped, until the next start. */
	readonly rows: readonly string[] | null;
}

/** A start under way, until its Agent runs or it goes back to its draft. */
interface Run {
	readonly draft: WorkbenchAgentDraft;
	/** The first message to send; null for a start that leaves its text in the Agent's input box. */
	readonly first: WorkbenchAgentFirstMessage | null;
	readonly settle: (end: WorkbenchAgentStartEnd) => void;
	step: 'asking' | 'starting' | 'taking';
	cards: LiveRequestCards | null;
	watch: WorkbenchAgentInterfaceWatch | null;
	stop: (() => void) | null;
	done: boolean;
}

/** What this window holds of one draft: what its box holds, its start, and what its Agent showed. */
interface Place {
	text: string;
	run: Run | null;
	/** Why a start in its terminal went back, until the page's input box shows again and takes it. */
	returned: WorkbenchAgentStartReturn | null;
	/** Whether the page shows while the Presentation catches up with a start that came back. */
	held: boolean;
	rows: readonly string[] | null;
	view: WorkbenchAgentStartView;
}

/** What the Agent's screen says of a start's first message, read as what comes of it. */
type StartRead =
	| { readonly kind: 'on'; readonly step: Run['step'] }
	| { readonly kind: 'delivered' }
	| {
			readonly kind: 'back';
			readonly reason: WorkbenchAgentStartReturn;
			readonly rows: readonly string[] | null;
	  }
	| { readonly kind: 'stays'; readonly refusal: LiveInterfaceRefusal | null };

const NO_REQUESTS: readonly PendingRequest[] = [];
const EMPTY: WorkbenchAgentStartView = {
	asksAside: false,
	first: null,
	pending: NO_REQUESTS,
	rows: null,
	starting: false,
};
const STATE_CHANGED: LiveAnswerResult = { kind: 'refused', reason: 'state-changed' };
const RUNNING: WorkbenchAgentStartEnd = { kind: 'running' };
const STARTING: StartRead = { kind: 'on', step: 'starting' };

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
			return { kind: 'delivered' };
		case 'unsure':
			return { kind: 'stays', refusal: null };
		case 'failed':
			switch (start.reason) {
				case 'exited':
				case 'not-found':
				case 'prompt-unconfirmed':
				case 'terminal-too-old':
				case 'unsupported-shell':
					return { kind: 'back', reason: start.reason, rows: start.rows };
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

/**
 * The starts of the drafts in this window's Panels: what each draft's input box holds, which never
 * leaves the window, and each start until its Agent runs. A start that goes back to its draft says
 * why, for its page to put the message back in the box; once the Agent runs, its conversation takes
 * over, given back a first message the Agent did not take. Nothing is stored.
 */
export class WorkbenchAgentStarts {
	readonly #act: AgentInterfaceAct | undefined;
	readonly #drafts: WorkbenchAgentDrafts;
	readonly #interfaces: WorkbenchAgentInterfaces | undefined;
	readonly #listeners = new Set<() => void>();
	readonly #places = new Map<TerminalPresentationId, Place>();
	readonly #sessions: ReturnedMessages;
	readonly #trust: boolean;
	#version = 0;

	/**
	 * `drafts` changes and starts the drafts; `interfaces` tells how each first message goes, and `act`
	 * answers what the Agent's screen asks meanwhile, its folder's trust where `trust` says the Session
	 * takes that answer.
	 */
	constructor(
		drafts: WorkbenchAgentDrafts,
		sessions: ReturnedMessages,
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
		if (place !== undefined) place.text = text;
		else if (text !== '') this.#places.set(presentationId, this.#place(text));
	}

	/**
	 * Starts the draft with the person's first message, which the page shows at once; null where a
	 * start is under way already.
	 */
	send(
		presentationId: TerminalPresentationId,
		draft: WorkbenchAgentDraft,
		first: WorkbenchAgentFirstMessage,
	): Promise<WorkbenchAgentStartEnd> | null {
		return this.#run(presentationId, draft, first, { kind: 'send', text: first.text });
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

	dispose(): void {
		for (const place of this.#places.values()) {
			if (place.run !== null) this.#close(place.run);
		}
		this.#places.clear();
		this.#listeners.clear();
	}

	#place(text: string): Place {
		return { held: false, returned: null, rows: null, run: null, text, view: EMPTY };
	}

	#run(
		presentationId: TerminalPresentationId,
		draft: WorkbenchAgentDraft,
		first: WorkbenchAgentFirstMessage | null,
		message: WorkbenchAgentDraftMessage | null,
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
				cards: null,
				done: false,
				draft,
				first,
				settle,
				step: 'starting',
				stop: null,
				watch: null,
			};
			begun.run = run;
			begun.held = false;
			begun.returned = null;
			begun.rows = null;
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
						(intent) => act(presentationId, intent),
						() => {
							if (!run.done) this.#update(place);
						},
						this.#trust,
					);
					run.cards = cards;
					cards.read(watch.getSnapshot());
					this.#update(place);
				},
				// Without cards, what the Agent asks shows as the Agent draws it.
				() => undefined,
			);
		}
		this.#read(presentationId, place, run);
	}

	#read(presentationId: TerminalPresentationId, place: Place, run: Run): void {
		const watch = run.watch;
		if (run.done || watch === null) return;
		run.cards?.read(watch.getSnapshot());
		const read = readStart(watch.getStart());
		switch (read.kind) {
			case 'on':
				run.step = read.step;
				this.#update(place);
				return;
			case 'delivered':
				this.#end(place, run);
				return;
			case 'back':
				this.#back(place, run, read.reason, read.rows, true);
				return;
			case 'stays':
				// The conversation that shows once the Agent runs gives the message back as it says.
				if (run.first !== null) {
					this.#sessions.returnMessage(presentationId, {
						refusal: read.refusal,
						text: run.first.text,
					});
				}
				this.#end(place, run);
		}
	}

	/**
	 * The Agent never ran: the draft stands again, and its page says why, shown meanwhile where the
	 * Presentation is `held` in its terminal until the Session puts the draft back.
	 */
	#back(
		place: Place,
		run: Run,
		reason: WorkbenchAgentStartReturn,
		rows: readonly string[] | null,
		held: boolean,
	): void {
		this.#close(run);
		place.run = null;
		place.held = held;
		place.rows = rows;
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
		run.stop?.();
		run.watch?.close();
		run.cards?.dispose();
		run.stop = null;
		run.watch = null;
		run.cards = null;
	}

	#update(place: Place): void {
		const { run } = place;
		const askedIn = run?.cards?.askedIn() ?? null;
		place.view = {
			asksAside:
				run !== null && (askedIn === 'terminal' || (run.step === 'asking' && askedIn === null)),
			first: run === null || run.first === null ? null : { message: run.first, step: run.step },
			pending: run?.cards?.pending() ?? NO_REQUESTS,
			rows: place.rows,
			starting: run !== null,
		};
		this.#changed();
	}

	#changed(): void {
		this.#version += 1;
		for (const listener of this.#listeners) listener();
	}
}
