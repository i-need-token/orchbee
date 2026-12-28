import type {
	LiveActResult,
	LiveConversationActivity,
	LiveInterfaceAct,
	LiveInterfaceReading,
} from '../../agent-conversation-live';
import { onlyTells } from '../../agent-conversation-policy';
import type {
	WorkbenchAgentConversationState,
	WorkbenchConversationPresence,
	WorkbenchConversationProvider,
} from '../types/workbench-agent-conversations';

/** How long the window may take to see an Agent it was told runs again. */
const BACK_MS = 15_000;
/** How long an Agent that runs again may show nothing that reads before that shows as it is. */
const BLANK_MS = 10_000;
/** How long it may only say what it is busy with, as that it signs in, before that shows as it is. */
const BUSY_MS = 5_000;
/**
 * How long one that comes back may show its input box before it counts as there, though the Session
 * has yet to see it in its conversation.
 */
const READY_MS = 3_000;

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

/**
 * What an Agent that comes back shows: something it asks of the person before it shows a conversation,
 * such as a sign-in, its input box, what it is `busy` with by itself, or nothing yet.
 */
function shownFirst(screen: LiveInterfaceReading | null): 'box' | 'busy' | 'question' | null {
	if (screen?.kind !== 'read') return null;
	const { surface } = screen;
	if (surface.kind === 'main') return 'box';
	return surface.kind === 'page' && onlyTells(surface.page) ? 'busy' : 'question';
}

/** What the window reads of the terminal beside the Session's word on its Agent. */
interface AgentTerminal {
	/** Whether one ran there and exited before this looked. */
	readonly left: boolean;
	/** What the Agent's screen shows; null where nothing reads it. */
	readonly screen: LiveInterfaceReading | null;
	/** Whether the Session starts one there now. */
	readonly starts: boolean;
}

/**
 * Whether the Agent whose conversation shows still runs in its terminal, and the way to open it there
 * again once it exited. One that runs again, or comes back by itself as after a restart, counts as
 * starting until its screen reads, since it shows nothing for its first seconds and then what it is
 * busy with for a moment, and one opened in a conversation until it is in that.
 */
export class WorkbenchAgentExit {
	readonly #act: LiveInterfaceAct;
	/** Since the Agent exited, until it can be talked to again. */
	#away = false;
	/** Runs out where an Agent that runs again shows nothing that reads. */
	#blank: ReturnType<typeof setTimeout> | null = null;
	/** Whether one that comes back has shown its input box for long enough to take messages. */
	#boxStands = false;
	/** Runs out where one goes on saying what it is busy with, which then `stands` as it is. */
	#busy: { stands: boolean; readonly timer: ReturnType<typeof setTimeout> } | null = null;
	readonly #changed: () => void;
	#opening: Opening | null = null;
	/** Whether the Agent was seen running here at all, before which none is there yet. */
	#ran = false;
	/** Runs out once the input box of one that comes back has shown for a while. */
	#ready: ReturnType<typeof setTimeout> | null = null;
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
		// The Session has yet to say, and nothing ran there when the window looked last.
		else if (followed.kind === 'locating' && terminal.left) this.#exited(true);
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
		this.#endWaits();
		this.#away = false;
		this.#ran = false;
		this.#runs = false;
		this.#opening?.settle(false);
	}

	#exited(left: boolean): void {
		this.#runs = false;
		this.#endWaits();
		if (this.#ran || left) this.#away = true;
		// It came up and is gone again.
		if (this.#opening?.ran === true) this.#opening.settle(false);
	}

	/**
	 * One comes to the terminal, and is there for the person once it asks them something, or its input
	 * box stands, as where the Session cannot see that it is in its conversation.
	 */
	#comes(screen: LiveInterfaceReading | null): void {
		this.#ran = true;
		this.#runs = true;
		if (this.#opening !== null) this.#opening.ran = true;
		const shown = this.#shows(screen);
		if (shown !== 'box') this.#endReady();
		if (shown === 'question' || this.#boxStands) {
			this.#back();
			return;
		}
		this.#endBlank();
		this.#away = true;
		if (shown === null) return;
		this.#ready ??= setTimeout(() => {
			this.#boxStands = true;
			this.#back();
			this.#changed();
		}, READY_MS);
	}

	#runsAgain(followed: WorkbenchAgentConversationState, screen: LiveInterfaceReading | null): void {
		this.#ran = true;
		this.#runs = true;
		this.#endReady();
		if (!this.#away) return;
		const opening = this.#opening;
		if (opening !== null) opening.ran = true;
		const reads = screen === null || this.#shows(screen) !== null;
		const inPlace = opening === null || opening.conversationId === null;
		if (reads && (inPlace || followed.kind === 'located')) this.#back();
		else {
			this.#blank ??= setTimeout(() => {
				this.#back();
				this.#changed();
			}, BLANK_MS);
		}
	}

	/**
	 * What the screen has for the person to go on with. What the Agent is busy with by itself is nothing
	 * yet, until it has said so for a while and then shows as what it asks does.
	 */
	#shows(screen: LiveInterfaceReading | null): 'box' | 'question' | null {
		const shown = shownFirst(screen);
		if (shown !== 'busy') {
			this.#endBusy();
			return shown;
		}
		this.#busy ??= {
			stands: false,
			timer: setTimeout(() => {
				if (this.#busy !== null) this.#busy.stands = true;
				this.#changed();
			}, BUSY_MS),
		};
		return this.#busy.stands ? 'question' : null;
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

	#endBusy(): void {
		if (this.#busy !== null) clearTimeout(this.#busy.timer);
		this.#busy = null;
	}

	#endReady(): void {
		if (this.#ready !== null) clearTimeout(this.#ready);
		this.#ready = null;
		this.#boxStands = false;
	}

	#endWaits(): void {
		this.#endBlank();
		this.#endBusy();
		this.#endReady();
	}
}
