import type {
	LiveActResult,
	LiveInterfaceAct,
	LiveInterfaceIntent,
	LiveInterfaceReading,
} from './agent-conversation-live-contract';
import { LiveWaits } from './LiveWaits';

/** How long the window may take to hear which conversation the Agent went to. */
const FOLLOWS_MS = 5_000;
/** How long the Session's reading may lag behind the list the Agent's screen opened. */
const READING_MS = 1_000;

const DONE: LiveActResult = { kind: 'done' };
const NO_EFFECT: LiveActResult = { kind: 'refused', reason: 'no-effect' };
const UNKNOWN_SCREEN: LiveActResult = { kind: 'refused', reason: 'unknown-screen' };

/**
 * The person's ways from this conversation to another one of the same Agent: a new one, an earlier one
 * by its ID, and Antigravity CLI's own list of them. The Session reads nothing of that list, so the
 * person picks from it in the terminal, and whatever else the Agent shows next ends it. The window
 * ends this conversation once it hears of the other one.
 */
export class LiveConversationSwitch {
	readonly #act: LiveInterfaceAct;
	readonly #changed: () => void;
	#disposed = false;
	/** Until when another conversation the window hears of is one the person went to from here. */
	#leavesUntil = 0;
	#listing = false;
	/** Whether the last reading was of a screen the Session cannot read, as the list is. */
	#unreadable = false;
	readonly #waits = new LiveWaits();

	constructor(act: LiveInterfaceAct, changed: () => void) {
		this.#act = act;
		this.#changed = changed;
	}

	/** Whether the Agent's list of conversations is on its screen because the person opened it here. */
	listing(): boolean {
		return this.#listing;
	}

	/** Whether another conversation the window hears of now is one the person went to from this one. */
	leaving(): boolean {
		return Date.now() < this.#leavesUntil;
	}

	/** The person goes on in this conversation, as by sending a message in it. */
	stay(): void {
		this.#leavesUntil = 0;
	}

	/** Takes what the Session reads of the Agent's screen now. */
	read(reading: LiveInterfaceReading): void {
		if (reading.kind === 'pending') return;
		this.#unreadable = reading.kind === 'unknown';
		this.#waits.look();
		if (!this.#listing || this.#unreadable) return;
		// Whether the person picked one or left the list, only the window's news of another tells.
		this.#listing = false;
		this.#leavesUntil = Date.now() + FOLLOWS_MS;
		this.#changed();
	}

	/** Has the Agent start another conversation, done once the window hears of it. */
	start(): Promise<LiveActResult> {
		return this.#go({ kind: 'new-conversation' });
	}

	/** Has the Agent go back to an earlier conversation, done once the window hears of it. */
	resume(conversationId: string): Promise<LiveActResult> {
		return this.#go({ conversationId, kind: 'resume' });
	}

	/** Opens the Agent's own list of its earlier conversations, done once the reading is of it. */
	async list(): Promise<LiveActResult> {
		const outcome = await this.#act({ kind: 'open-conversations' });
		if (outcome.kind === 'refused') return outcome;
		// A reading from before the list opened would otherwise end it at once.
		const shows = await this.#waits.until(() => this.#unreadable, READING_MS);
		if (this.#disposed) return DONE;
		if (!shows) return outcome.kind === 'confirmed' ? UNKNOWN_SCREEN : NO_EFFECT;
		this.#leavesUntil = Infinity;
		this.#listing = true;
		this.#changed();
		return DONE;
	}

	dispose(): void {
		this.#disposed = true;
		this.#waits.end();
	}

	async #go(intent: LiveInterfaceIntent): Promise<LiveActResult> {
		this.#leavesUntil = Infinity;
		const outcome = await this.#act(intent);
		if (outcome.kind === 'refused') {
			this.stay();
			return outcome;
		}
		const gone = await this.#waits.until(() => this.#disposed, FOLLOWS_MS);
		// The Agent is in the other conversation, however late the window hears of it.
		if (gone || outcome.kind === 'confirmed') return DONE;
		this.stay();
		return NO_EFFECT;
	}
}
