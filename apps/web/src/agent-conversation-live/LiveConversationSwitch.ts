import type { LiveActResult } from './agent-conversation-live-contract';
import type { LiveInterfaceIntent } from './live-interface-contract';
import type { LiveDriver } from './LiveDriver';
import { LiveWaits } from './LiveWaits';

/** How long the window may take to hear which conversation the Agent went to. */
const FOLLOWS_MS = 5_000;

const DONE: LiveActResult = { kind: 'done' };
const NO_EFFECT: LiveActResult = { kind: 'refused', reason: 'no-effect' };

/**
 * The person's ways from this conversation to another one of the same Agent: a new one, a copy of
 * this one, and an earlier one by its ID, which they pick from the conversation's own list. The
 * window ends this conversation once it hears of the other one.
 */
export class LiveConversationSwitch {
	#disposed = false;
	readonly #driver: LiveDriver;
	/** Until when another conversation the window hears of is one the person went to from here. */
	#leavesUntil = 0;
	readonly #waits = new LiveWaits();

	constructor(driver: LiveDriver) {
		this.#driver = driver;
	}

	/** Whether another conversation the window hears of now is one the person went to from this one. */
	leaving(): boolean {
		return Date.now() < this.#leavesUntil;
	}

	/** The person goes on in this conversation, as by sending a message in it. */
	stay(): void {
		this.#leavesUntil = 0;
	}

	/** Has the Agent start another conversation, done once the window hears of it. */
	start(): Promise<LiveActResult> {
		return this.#go({ kind: 'new-conversation' });
	}

	/** Has the Agent go on in a copy of this conversation, done once the window hears of it. */
	copy(): Promise<LiveActResult> {
		return this.#go({ arguments: null, kind: 'command', name: 'fork' });
	}

	/** Has the Agent go back to an earlier conversation, done once the window hears of it. */
	resume(conversationId: string): Promise<LiveActResult> {
		return this.#go({ conversationId, kind: 'resume' });
	}

	dispose(): void {
		this.#disposed = true;
		this.#waits.end();
	}

	async #go(intent: LiveInterfaceIntent): Promise<LiveActResult> {
		this.#leavesUntil = Infinity;
		const outcome = await this.#driver.act(intent);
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
