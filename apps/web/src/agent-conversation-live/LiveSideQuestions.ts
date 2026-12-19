import type { ConversationSideQuestion } from '../agent-conversation-model';
import { sideQuestionIn } from '../agent-conversation-policy';
import type { ConversationOutgoingMessage } from '../agent-conversation-view';
import type {
	LiveActResult,
	LiveConversationActivity,
	LiveInterfaceAct,
	LiveInterfaceIntent,
	LiveInterfaceOutcome,
	LiveInterfaceReading,
	LiveInterfaceSideQuestion,
	LiveSendResult,
} from './agent-conversation-live-contract';
import { LiveWaits } from './LiveWaits';

/** The Agent's command that asks it a question on the side, by its name without the slash. */
const SIDE_COMMAND = 'btw';
/** How long the Agent's screen may go without a question the Agent took before it got no answer. */
const SHOWS_WITHIN_MS = 5000;
/**
 * How long an answer the Agent's screen shows may go without its words before only the screen has
 * them, as the Agent's record holds them a moment after the screen shows them.
 */
const WORDS_WITHIN_MS = 1500;
/** The longest one timer waits, as a timer takes no more than 2^31 - 1 milliseconds. */
const LONGEST_WAIT = 24 * 60 * 60 * 1000;

const DONE: LiveSendResult = { kind: 'done' };
const CLOSED: LiveActResult = { kind: 'done' };
const NOT_SHOWN: LiveActResult = { kind: 'refused', reason: 'state-changed' };
const CLOSE: LiveInterfaceIntent = { kind: 'close-side-question' };

/**
 * Where a question stands here: it waits for the turn under way to end; it goes to the Agent; the
 * Agent answers it; its answer shows without its words, which the Agent's record holds a moment later
 * or never; it is answered; or it is gone without an answer.
 */
type AskedState = 'answered' | 'answering' | 'asking' | 'unanswered' | 'waiting' | 'wordless';

/** A question asked on the side, as this conversation follows it. */
interface Asked {
	readonly id: string;
	/** The person's own words where they asked it here, else the words the Agent's screen shows. */
	question: string;
	/** The words the Agent's screen showed for it last; null before it showed it. */
	onScreen: string | null;
	readonly time: number;
	readonly after: string | null;
	/** Whether the person asked it here, which keeps their words whatever the screen shows of them. */
	readonly own: boolean;
	state: AskedState;
	answer: string | null;
	/** Cancelled while it waited, so it never goes. */
	cancelled: boolean;
	/** Whether the command that asks it is on its way to the Agent now. */
	typing: boolean;
	/** When the Agent took it, while its screen has yet to show it; null otherwise. */
	takenAt: number | null;
	/** It as the conversation shows it, the same object until that changes. */
	shown: ConversationSideQuestion | null;
}

function busy(activity: LiveConversationActivity): boolean {
	return activity === 'working' || activity === 'waiting';
}

function withoutSpace(text: string): string {
	return text.replace(/\s+/gu, '');
}

/** Whether the screen shows `asked` with these words, as the person wrote them or the screen did. */
function namedBy(asked: Asked, words: string): boolean {
	const key = withoutSpace(words);
	return (
		withoutSpace(asked.question) === key ||
		(asked.onScreen !== null && withoutSpace(asked.onScreen) === key)
	);
}

function answeredState({ state }: Asked): boolean {
	return state === 'answered' || state === 'wordless';
}

function shownState(state: AskedState): ConversationSideQuestion['state'] {
	switch (state) {
		case 'asking':
		case 'answering':
		case 'wordless':
			return 'answering';
		case 'answered':
		case 'unanswered':
		case 'waiting':
			return state;
	}
}

function sameShown(one: ConversationSideQuestion, other: ConversationSideQuestion): boolean {
	return (
		one.question === other.question &&
		one.state === other.state &&
		one.answer === other.answer &&
		one.answerOnScreen === other.answerOnScreen &&
		one.canCancel === other.canCancel
	);
}

/**
 * The questions asked the Agent on the side, as `/btw` and a question asks one, which its screen
 * shows with the answer above its input box and apart from the conversation, while no turn holds
 * them: so each shows here after the entry the record ended with when it was asked, and lasts as
 * long as the conversation does here, with the last answer the screen showed for it, since neither
 * the record nor the Agent keeps either.
 *
 * One asked here goes once the turn under way ends, as the Agent's other commands do, and goes only
 * once; one the person asked in the Agent's terminal shows as the screen shows it. The screen shows
 * one at a time: the one it showed last is gone once the input box shows without it, which got no
 * answer if the Agent still answered it then, as after a stop. A page or the Agent's list of models
 * hides it for as long as it shows, which leaves each question as it was.
 */
export class LiveSideQuestions {
	readonly #act: LiveInterfaceAct;
	#activity: LiveConversationActivity;
	#asked: readonly Asked[] = [];
	readonly #changed: () => void;
	#disposed = false;
	/** Whether a page or the Agent's list of models hides the question its screen shows. */
	#hidden = false;
	/** The entry the Agent's record ends with now; null where it holds none yet. */
	readonly #lastEntry: () => string | null;
	/** The question the Agent's screen shows; null where it shows none. */
	#onScreen: Asked | null = null;
	#shown: readonly ConversationSideQuestion[] = [];
	readonly #timers = new Set<ReturnType<typeof setTimeout>>();
	/** What waits for the turn under way to end. */
	readonly #waits = new LiveWaits();

	constructor(
		act: LiveInterfaceAct,
		changed: () => void,
		lastEntry: () => string | null,
		activity: LiveConversationActivity,
	) {
		this.#act = act;
		this.#activity = activity;
		this.#changed = changed;
		this.#lastEntry = lastEntry;
	}

	/** The questions in the order asked, the same list until one of them changes. */
	asked(): readonly ConversationSideQuestion[] {
		return this.#shown;
	}

	/** Asks the question `message` asks on the side; null for a message that asks none. */
	ask(message: ConversationOutgoingMessage): Promise<LiveSendResult> | null {
		const question = sideQuestionIn(message.text);
		if (question === null) return null;
		const asked = this.#add(question, message.localId);
		this.#publish();
		return this.#send(asked);
	}

	/**
	 * Cancels the question with this id: one that waits is not asked, and leaves the conversation; one
	 * the Agent's screen shows it answering closes there, which then shows it got no answer.
	 */
	async cancel(questionId: string): Promise<LiveActResult> {
		const asked = this.#asked.find(({ id }) => id === questionId);
		if (asked === undefined) return CLOSED;
		if (asked.state === 'waiting') {
			asked.cancelled = true;
			this.#remove(asked);
			this.#waits.look();
			return CLOSED;
		}
		// Another question the screen shows instead would close in its place.
		if (this.#onScreen !== asked || this.#hidden) return NOT_SHOWN;
		const closed = await this.#act(CLOSE);
		return closed.kind === 'refused' ? closed : CLOSED;
	}

	/** Takes what the Session reads of the Agent's screen now. */
	read(reading: LiveInterfaceReading): void {
		if (this.#disposed || reading.kind === 'pending' || reading.kind === 'unknown') return;
		let side: LiveInterfaceSideQuestion | undefined;
		if (reading.kind === 'read') {
			const { surface } = reading;
			if (surface.kind !== 'main' || surface.models !== null) {
				if (this.#hidden) return;
				this.#hidden = true;
				this.#publish();
				return;
			}
			side = surface.sideQuestion;
		}
		// The input box shows, or no Agent does any more.
		this.#hidden = false;
		if (side === undefined) this.#gone();
		else this.#show(side);
		this.#late();
		this.#publish();
	}

	setActivity(activity: LiveConversationActivity): void {
		this.#activity = activity;
		this.#waits.look();
	}

	dispose(): void {
		this.#disposed = true;
		for (const timer of this.#timers) clearTimeout(timer);
		this.#timers.clear();
		this.#waits.end();
	}

	/** Asks `asked` once the turn under way ends, as the Agent takes its commands only then. */
	async #send(asked: Asked): Promise<LiveSendResult> {
		while (!this.#disposed && !asked.cancelled && busy(this.#activity)) {
			await this.#waits.until(() => asked.cancelled || !busy(this.#activity), LONGEST_WAIT);
		}
		if (this.#disposed || asked.cancelled) return DONE;
		if (asked.state === 'waiting') {
			asked.state = 'asking';
			this.#publish();
		}
		asked.typing = true;
		let typed: LiveInterfaceOutcome;
		try {
			typed = await this.#act({ arguments: asked.question, kind: 'command', name: SIDE_COMMAND });
		} finally {
			asked.typing = false;
		}
		if (this.#disposed) return DONE;
		if (typed.kind === 'refused' && asked.onScreen === null) {
			// It did not go, so it leaves the conversation and comes back into the input box with why.
			this.#remove(asked);
			return typed;
		}
		if (asked.onScreen === null) {
			asked.state = 'answering';
			asked.takenAt = Date.now();
			this.#after(SHOWS_WITHIN_MS, () => {
				if (!this.#hidden) this.#late();
			});
		}
		this.#publish();
		return DONE;
	}

	#add(question: string, id: string | null): Asked {
		const asked: Asked = {
			after: this.#lastEntry(),
			answer: null,
			cancelled: false,
			id: id ?? globalThis.crypto.randomUUID(),
			onScreen: null,
			own: id !== null,
			question,
			shown: null,
			// One asked here while the Agent works waits for its turn to end, as the Agent takes it then.
			state: id !== null && busy(this.#activity) ? 'waiting' : 'asking',
			takenAt: null,
			time: Date.now(),
			typing: false,
		};
		this.#asked = [...this.#asked, asked];
		return asked;
	}

	#remove(asked: Asked): void {
		if (this.#onScreen === asked) this.#onScreen = null;
		if (!this.#asked.includes(asked)) return;
		this.#asked = this.#asked.filter((one) => one !== asked);
		this.#publish();
	}

	/** Takes `side` as the question the Agent's screen shows now. */
	#show(side: LiveInterfaceSideQuestion): void {
		const asked = this.#find(side) ?? this.#add(side.question, null);
		if (this.#onScreen !== asked) {
			if (this.#onScreen !== null) this.#leave(this.#onScreen);
			this.#onScreen = asked;
		}
		asked.onScreen = side.question;
		asked.takenAt = null;
		if (!asked.own) asked.question = side.question;
		if (side.state === 'answering') {
			asked.state = 'answering';
		} else if (side.answer !== null) {
			asked.state = 'answered';
			asked.answer = side.answer;
		} else if (asked.answer !== null) {
			// The words it showed before stay, as where the person pages back to it in the terminal.
			asked.state = 'answered';
		} else if (asked.state !== 'answered' && asked.state !== 'wordless') {
			asked.state = 'wordless';
			this.#after(WORDS_WITHIN_MS, () => {
				if (asked.state === 'wordless') asked.state = 'answered';
			});
		}
	}

	/**
	 * Which question the screen shows: the one it showed before goes on in the same words; else the
	 * one asked here last, once it went, whatever words the screen gives it; else one it shows again,
	 * the last for one it answers, as after a moment the screen did not show it, and any for one it
	 * answered, as one the person pages back to in the terminal; else none here yet. One the screen
	 * answers again after its answer showed is another, asked in the same words.
	 */
	#find(side: LiveInterfaceSideQuestion): Asked | null {
		const shows = (asked: Asked): boolean =>
			!(side.state === 'answering' && answeredState(asked)) && namedBy(asked, side.question);
		const onScreen = this.#onScreen;
		if (onScreen !== null && shows(onScreen)) return onScreen;
		const expected = this.#expected();
		if (expected !== null) return expected;
		for (let index = this.#asked.length - 1; index >= 0; index -= 1) {
			const asked = this.#asked[index];
			if (asked === undefined || asked.state === 'waiting') continue;
			if (shows(asked)) return asked;
			if (side.state === 'answering') return null;
		}
		return null;
	}

	/** The question asked here last that went to the Agent, while its screen has yet to show it. */
	#expected(): Asked | null {
		for (let index = this.#asked.length - 1; index >= 0; index -= 1) {
			const asked = this.#asked[index];
			if (asked === undefined || !asked.own || (asked.state === 'waiting' && !asked.typing)) {
				continue;
			}
			const going = asked.typing || asked.takenAt !== null;
			return going && asked.onScreen === null ? asked : null;
		}
		return null;
	}

	/** The screen shows no question now. */
	#gone(): void {
		if (this.#onScreen !== null) this.#leave(this.#onScreen);
		this.#onScreen = null;
	}

	/** The screen no longer shows `asked`: one the Agent still answered got no answer. */
	#leave(asked: Asked): void {
		if (asked.state === 'asking' || asked.state === 'answering') asked.state = 'unanswered';
		else if (asked.state === 'wordless') asked.state = 'answered';
	}

	/** The questions the Agent took that its screen has not shown since, which got no answer. */
	#late(): void {
		const now = Date.now();
		for (const asked of this.#asked) {
			if (asked.takenAt === null || now - asked.takenAt < SHOWS_WITHIN_MS) continue;
			asked.takenAt = null;
			asked.state = 'unanswered';
		}
	}

	/** Runs `task` once `milliseconds` have passed, and takes the questions anew. */
	#after(milliseconds: number, task: () => void): void {
		const timer = setTimeout(() => {
			this.#timers.delete(timer);
			if (this.#disposed) return;
			task();
			this.#publish();
		}, milliseconds);
		this.#timers.add(timer);
	}

	/** Takes the questions as they now stand, and says so where any of them changed. */
	#publish(): void {
		if (this.#disposed) return;
		const shown = this.#asked.map((asked) => {
			const next = this.#shownOf(asked);
			if (asked.shown === null || !sameShown(asked.shown, next)) asked.shown = next;
			return asked.shown;
		});
		const same =
			shown.length === this.#shown.length &&
			shown.every((question, index) => question === this.#shown[index]);
		if (same) return;
		this.#shown = shown;
		this.#changed();
	}

	#shownOf(asked: Asked): ConversationSideQuestion {
		const onScreen = this.#onScreen === asked && !this.#hidden;
		const state = shownState(asked.state);
		return {
			after: asked.after,
			answer: state === 'answered' ? asked.answer : null,
			answerOnScreen: onScreen && state === 'answered' && asked.answer === null,
			canCancel: asked.state === 'waiting' || (onScreen && state === 'answering'),
			id: asked.id,
			question: asked.question,
			state,
			time: asked.time,
		};
	}
}
