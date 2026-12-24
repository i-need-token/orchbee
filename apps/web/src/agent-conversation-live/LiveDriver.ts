import { joinedTexts } from '../agent-conversation-model';
import type {
	LiveInterfaceAct,
	LiveInterfaceIntent,
	LiveInterfaceOutcome,
	LiveInterfaceReply,
} from './live-interface-contract';
import { withoutSpace } from './withoutSpace';

/** How long after the last key the Session's reading may still lag behind the Agent's screen. */
const SETTLE_MS = 400;

/** The intents that show a page of the Agent's for the person, where the others pass theirs. */
const SHOW_PAGES: ReadonlySet<LiveInterfaceIntent['kind']> = new Set([
	'close-page',
	'command',
	'fill-field',
	'open-conversations',
	'open-request',
	'open-tab',
	'press-key',
]);

/** A text that came out of the Agent's input box or queue, for the person's own box to take. */
interface HandedBackText {
	readonly id: string;
	readonly text: string;
	/** Whether the person asked for it, as by editing a message that waits. */
	readonly asked: boolean;
}

/** The text an intent types, which needs no way back where the Agent's box held just that already. */
function typedBy(intent: LiveInterfaceIntent): string | null {
	if (intent.kind === 'send') return intent.text;
	if (intent.kind !== 'command') return null;
	return intent.arguments === null ? `/${intent.name}` : `/${intent.name} ${intent.arguments}`;
}

/**
 * The one way from a conversation to its Agent's screen: carries out what the person asks there and
 * keeps every text that had to leave the Agent's input box or queue for it, until the person's own
 * input box takes it, so that nothing anyone typed is ever lost. The Session carries out one at a
 * time, and another waits there for its turn.
 */
export class LiveDriver {
	readonly #act: LiveInterfaceAct;
	readonly #changed: () => void;
	#disposed = false;
	#going = 0;
	readonly #handBack: (text: string) => void;
	#handed: readonly HandedBackText[] = [];
	readonly #known: (() => readonly string[])[] = [];
	#passing = 0;
	#serial = 0;
	readonly #settled: () => void;
	#settling: ReturnType<typeof setTimeout> | null = null;

	/**
	 * `changed` hears that the texts to take back changed, `settled` that the last of what was under
	 * way is over and the Agent's screen reads as it left it. What comes back after the conversation
	 * no longer shows goes to `handBack`, what comes back at once as one text.
	 */
	constructor(
		act: LiveInterfaceAct,
		handlers: {
			readonly changed: () => void;
			readonly handBack: (text: string) => void;
			readonly settled: () => void;
		},
	) {
		this.#act = act;
		this.#changed = handlers.changed;
		this.#handBack = handlers.handBack;
		this.#settled = handlers.settled;
	}

	/** Whether nothing is under way, and the Agent's screen reads as the last of it left that. */
	get quiet(): boolean {
		return this.#going === 0 && this.#settling === null;
	}

	/** Whether what is under way, or just was, goes through pages of the Agent's by itself. */
	get passing(): boolean {
		return this.#passing > 0;
	}

	/**
	 * Takes what tells texts the conversation holds that the Agent's box or queue may hold too, those
	 * of the one taken first ahead of the others.
	 */
	knows(known: () => readonly string[]): void {
		this.#known.push(known);
	}

	/** Carries out `intent`; the texts that made room for it come back to the person. */
	async act(intent: LiveInterfaceIntent): Promise<LiveInterfaceOutcome> {
		const { displaced, outcome } = await this.reply(intent);
		const typed = typedBy(intent);
		const key = typed === null ? null : withoutSpace(typed);
		this.handBack(displaced.filter((text) => withoutSpace(text) !== key));
		return outcome;
	}

	/** Carries out `intent` for a caller that sees to the texts that made room for it itself. */
	reply(intent: LiveInterfaceIntent): Promise<LiveInterfaceReply> {
		return this.#during(!SHOW_PAGES.has(intent.kind), () =>
			this.#act(intent, [...new Set(this.#known.flatMap((known) => known()))]),
		);
	}

	/** Does `work`, which goes through pages of the Agent's by itself from its start to its end. */
	through<Result>(work: () => Promise<Result>): Promise<Result> {
		return this.#during(true, work);
	}

	/** The texts that wait for the person's input box, the first that came back first. */
	handedBack(): readonly HandedBackText[] {
		return this.#handed;
	}

	/** Gives `texts` back to the person; `asked` where they asked for them. */
	handBack(texts: readonly string[], asked = false): void {
		const given = texts.filter((text) => text.trim() !== '');
		if (given.length === 0) return;
		if (this.#disposed) {
			this.#handBack(given.reduce(joinedTexts));
			return;
		}
		this.#handed = [
			...this.#handed,
			...given.map((text) => {
				this.#serial += 1;
				return { asked, id: String(this.#serial), text };
			}),
		];
		this.#changed();
	}

	/** The person's input box has the text with this id. */
	take(id: string): void {
		if (!this.#handed.some((one) => one.id === id)) return;
		this.#handed = this.#handed.filter((one) => one.id !== id);
		this.#changed();
	}

	dispose(): void {
		this.#disposed = true;
		if (this.#settling !== null) clearTimeout(this.#settling);
		this.#settling = null;
		const left = this.#handed.map(({ text }) => text);
		this.#handed = [];
		if (left.length > 0) this.#handBack(left.reduce(joinedTexts));
	}

	/** Does `work`, which `passes` through pages of the Agent's by itself or shows them for the person. */
	async #during<Result>(passes: boolean, work: () => Promise<Result>): Promise<Result> {
		this.#going += 1;
		if (passes) this.#passing += 1;
		if (this.#settling !== null) clearTimeout(this.#settling);
		this.#settling = null;
		try {
			return await work();
		} finally {
			this.#going -= 1;
			if (this.#going === 0 && !this.#disposed) {
				this.#settling = setTimeout(() => {
					this.#settling = null;
					this.#passing = 0;
					this.#settled();
				}, SETTLE_MS);
			}
		}
	}
}
