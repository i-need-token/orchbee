import type {
	LiveInterfaceAct,
	LiveInterfaceIntent,
	LiveInterfaceReading,
	LiveInterfaceReply,
} from './live-interface-contract';

/** How long a request waits at most for the Agent's own list to close before it. */
const CLOSES_MS = 500;

/**
 * The person's Ctrl+C in the conversation, which the Session types into the Agent's terminal as that
 * key. One that stops nothing may have the next one end the Agent, however much later that comes,
 * until any other key goes in there. The person's other keys go to the conversation instead, so the
 * Session takes that back as soon as they go on with anything else, and hears with each Ctrl+C whether
 * it comes right after the last one: only that one may end the Agent.
 */
export class LiveControlC {
	readonly #act: LiveInterfaceAct;
	/** Whether the person did nothing else since their last one. */
	#again = false;
	readonly #changed: () => void;
	readonly #closing: () => Promise<unknown> | null;
	/** The last request while any is under way, as the Session is to hear of each in its order. */
	#last: Promise<LiveInterfaceReply> | null = null;
	/** Whether the person went on since the last one, of which the Agent's screen may yet say something. */
	#passed = false;
	/** Whether that screen says that the next one ends the Agent. */
	#reads = false;
	readonly #takesBack: boolean;

	constructor(
		act: LiveInterfaceAct,
		{
			changed,
			closing,
			takesBack,
		}: {
			/** Hears that `armed` may differ. */
			readonly changed: () => void;
			/**
			 * What closes on the Agent's screen now, as its list of models does with the menu here, by a key
			 * that would take back what a Ctrl+C before it does; null for nothing.
			 */
			readonly closing: () => Promise<unknown> | null;
			/** Whether the Session knows what the next one does, and takes that back. */
			readonly takesBack: boolean;
		},
	) {
		this.#act = act;
		this.#changed = changed;
		this.#closing = closing;
		this.#takesBack = takesBack;
	}

	/** Whether the next one ends the Agent, as far as the person has not gone on since. */
	get armed(): boolean {
		return this.#reads && !this.#passed;
	}

	/** Takes the Agent's screen as it reads now. */
	read(reading: LiveInterfaceReading): void {
		const drawn = reading.kind === 'read' || reading.kind === 'unknown';
		this.#reads = drawn && reading.exitArmed === true;
		// The next Agent there knows nothing of the last one's.
		if (!drawn) this.#again = false;
		this.#settle();
	}

	/** Types one for the person; false for one that did not go in. */
	async type(): Promise<boolean> {
		const again = this.#again || this.armed;
		this.#again = true;
		const { outcome } = await this.#ask({ again, kind: 'control-c' });
		const typed = outcome.kind !== 'refused' || outcome.reason === 'agent-gone';
		if (typed && this.#again) this.#passed = false;
		if (!typed && this.#last === null) this.#again = false;
		this.#changed();
		return typed;
	}

	/** The person goes on with anything else in the conversation. */
	goOn(): void {
		if (!this.#again && !this.armed) return;
		this.#again = false;
		if (!this.#takesBack) return;
		this.#passed = true;
		void this.#ask({ kind: 'disarm-exit' }).then(this.#changed);
		this.#changed();
	}

	async #ask(intent: LiveInterfaceIntent): Promise<LiveInterfaceReply> {
		const act = async (): Promise<LiveInterfaceReply> => {
			const closing = this.#closing();
			if (closing !== null) {
				await Promise.race([closing, new Promise((resolve) => setTimeout(resolve, CLOSES_MS))]);
			}
			return this.#act(intent, []);
		};
		const asked = this.#last === null ? act() : this.#last.then(act);
		this.#last = asked;
		const reply = await asked;
		if (this.#last === asked) {
			this.#last = null;
			this.#settle();
		}
		return reply;
	}

	/** Once nothing from here is under way, what the Agent's screen says next is of a later one. */
	#settle(): void {
		if (!this.#reads && this.#last === null) this.#passed = false;
	}
}
