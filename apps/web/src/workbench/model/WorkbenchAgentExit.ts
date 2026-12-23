import type {
	LiveActResult,
	LiveConversationActivity,
	LiveInterfaceAct,
	LiveInterfaceReading,
} from '../../agent-conversation-live';
import type {
	WorkbenchAgentConversationState,
	WorkbenchConversationPresence,
	WorkbenchConversationProvider,
} from '../types/workbench-agent-conversations';

/** How long the window may take to see an Agent it was told runs again. */
const BACK_MS = 15_000;
/** How long an Agent that runs again may show nothing that reads before that shows as it is. */
const BLANK_MS = 10_000;

const DONE: LiveActResult = { kind: 'done' };
const BUSY: LiveActResult = { kind: 'refused', reason: 'busy' };
const NO_EFFECT: LiveActResult = { kind: 'refused', reason: 'no-effect' };

/** That no Agent runs in the terminal: it exited, or starts there again. */
type AgentAway = Extract<LiveConversationActivity, 'ended' | 'opening'>;

/** The person's way back to the Agent, while it is under way. */
interface Opening {
	/** The conversation it opens in; null for a new one. */
	readonly conversationId: string | null;
	/** Answers whether the Agent is there, once that is known. */
	readonly settle: (there: boolean) => void;
	/** Whether it was seen running since. */
	ran: boolean;
}

/** Where the terminal's Agent is, as the Session says; null where it does not say. */
function agentPresence(
	followed: WorkbenchAgentConversationState,
): WorkbenchConversationPresence | null {
	switch (followed.kind) {
		case 'absent':
			if (followed.reason === 'no-agent') return 'left';
			return followed.reason === 'returning' ? 'returning' : 'here';
		case 'located':
			return followed.agent;
		case 'locating':
		case 'unavailable':
			return null;
	}
}

/** Whether the Agent asks something of the person before it shows a conversation, such as a sign-in. */
function asksFirst(screen: LiveInterfaceReading | null): boolean {
	return screen?.kind === 'read' && screen.surface.kind !== 'main';
}

/** What the window reads of the terminal beside the Session's word on its Agent. */
interface AgentTerminal {
	/** Whether one ran there before this looked. */
	readonly left: boolean;
	/** What the Agent's screen shows; null where nothing reads it. */
	readonly screen: LiveInterfaceReading | null;
	/** Whether the Session starts one there now. */
	readonly starts: boolean;
}

/**
 * Whether the Agent whose conversation shows still runs in its terminal, and the way to open it there
 * again once it exited. One that runs again, or comes back by itself as after a restart, counts as
 * starting until its screen reads, since it shows nothing for its first seconds, and one opened in a
 * conversation until it is in that.
 */
export class WorkbenchAgentExit {
	readonly #act: LiveInterfaceAct;
	/** Since the Agent exited, until it can be talked to again. */
	#away = false;
	/** Runs out where an Agent that runs again shows nothing that reads. */
	#blank: ReturnType<typeof setTimeout> | null = null;
	readonly #changed: () => void;
	#opening: Opening | null = null;
	/** Whether the Agent was seen running here at all, before which none is there yet. */
	#ran = false;
	#runs = false;

	/** `act` types into the terminal; `changed` hears that what `look` answers may be another now. */
	constructor(act: LiveInterfaceAct, changed: () => void) {
		this.#act = act;
		this.#changed = changed;
	}

	/** Whether the person has it opened again now, so that a conversation it comes to is their choice. */
	get opens(): boolean {
		return this.#opening !== null;
	}

	/** What the Session says of the terminal now; null where the Agent runs, or none has yet. */
	look(followed: WorkbenchAgentConversationState, terminal: AgentTerminal): AgentAway | null {
		const presence = agentPresence(followed);
		if (presence === 'here') this.#runsAgain(followed, terminal.screen);
		else if (presence === 'returning' || (presence === 'left' && terminal.starts)) {
			this.#comes(terminal.screen);
		} else if (presence === 'left') this.#exited(terminal.left || followed.kind === 'located');
		if (!this.#away) return null;
		return this.#runs || this.#opening !== null ? 'opening' : 'ended';
	}

	/**
	 * Opens the Agent, one of `provider`, again in the conversation with this ID, or in a new one for
	 * null, done once it can be talked to there.
	 */
	async open(
		provider: WorkbenchConversationProvider,
		conversationId: string | null,
	): Promise<LiveActResult> {
		if (!this.#away) return DONE;
		if (this.#opening !== null) return BUSY;
		const there = new Promise<boolean>((resolve) => {
			this.#opening = { conversationId, ran: this.#runs, settle: resolve };
		});
		this.#changed();
		const { outcome } = await this.#act({ conversationId, kind: 'reopen', provider }, []);
		let result: LiveActResult;
		if (outcome.kind === 'refused') result = outcome;
		else {
			const timer = setTimeout(() => this.#opening?.settle(false), BACK_MS);
			result = (await there) ? DONE : NO_EFFECT;
			clearTimeout(timer);
		}
		this.#opening = null;
		this.#changed();
		return result;
	}

	/** Forgets it all, as where another Agent runs in the terminal now, or nothing shows it any more. */
	reset(): void {
		this.#endBlank();
		this.#away = false;
		this.#ran = false;
		this.#runs = false;
		this.#opening?.settle(false);
	}

	#exited(left: boolean): void {
		this.#runs = false;
		this.#endBlank();
		if (this.#ran || left) this.#away = true;
		// It came up and is gone again.
		if (this.#opening?.ran === true) this.#opening.settle(false);
	}

	/** One comes to the terminal, and is there for the person once it asks them something. */
	#comes(screen: LiveInterfaceReading | null): void {
		this.#ran = true;
		this.#runs = true;
		if (this.#opening !== null) this.#opening.ran = true;
		if (asksFirst(screen)) this.#back();
		else {
			this.#endBlank();
			this.#away = true;
		}
	}

	#runsAgain(followed: WorkbenchAgentConversationState, screen: LiveInterfaceReading | null): void {
		this.#ran = true;
		this.#runs = true;
		if (!this.#away) return;
		const opening = this.#opening;
		if (opening !== null) opening.ran = true;
		const reads = screen === null || screen.kind === 'read';
		const inPlace = opening === null || opening.conversationId === null;
		if (reads && (inPlace || followed.kind === 'located')) this.#back();
		else {
			this.#blank ??= setTimeout(() => {
				this.#back();
				this.#changed();
			}, BLANK_MS);
		}
	}

	#back(): void {
		this.#endBlank();
		this.#away = false;
		this.#opening?.settle(true);
	}

	#endBlank(): void {
		if (this.#blank !== null) clearTimeout(this.#blank);
		this.#blank = null;
	}
}
