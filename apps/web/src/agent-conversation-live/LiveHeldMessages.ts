import {
	joinedTexts,
	type AgentConversation,
	type QueuedMessage,
} from '../agent-conversation-model';
import { agentOutOfReach, onlyTells } from '../agent-conversation-policy';
import type { ConversationOutgoingMessage, ConversationSnapshot } from '../agent-conversation-view';
import type {
	LiveActResult,
	LiveConversationActivity,
	LiveSendResult,
} from './agent-conversation-live-contract';
import type { LiveInterfaceReading } from './live-interface-contract';
import type { LiveDriver } from './LiveDriver';
import { kindOf, shownTurn } from './outgoing-messages';

const DONE: LiveActResult = { kind: 'done' };
const GONE: LiveActResult = { kind: 'refused', reason: 'agent-gone' };

/** A message that waits for the Agent. */
interface Held {
	readonly message: ConversationOutgoingMessage;
	readonly sentAt: number;
	/** Says what became of it to what sent it. */
	readonly settle: (result: LiveSendResult) => void;
}

/** Whether the screen only says what the Agent is busy with, after which its input box comes by itself. */
function saysBusy(reading: LiveInterfaceReading): boolean {
	if (reading.kind !== 'read') return false;
	const { surface } = reading;
	return surface.kind === 'page' && onlyTells(surface.page);
}

/** Settles `held` with `result`, the last one first, as each comes back before what the box holds. */
function settleAll(held: readonly Held[], result: LiveSendResult): void {
	for (const { settle } of [...held].reverse()) settle(result);
}

/**
 * What the person sends while the Agent starts again in its terminal, in the conversation it comes
 * back to, or only says what it is busy with, as that it signs in. The first shows at once as the
 * turn it starts, and those after it as the queue they go into. They go to the Agent in their order
 * once its own input box stands, so after what the Agent asks the person first. Where it does not
 * come back, or one does not go, that one and those after it come back to the person.
 */
export class LiveHeldMessages {
	/** What the Agent does, as the Session observes it. */
	readonly #activity: () => LiveConversationActivity;
	/** Whether the first went to the Agent, or is on its way: what still waits then waits behind it. */
	#begun = false;
	readonly #changed: () => void;
	readonly #driver: LiveDriver;
	/** Whether one of them is on its way to the Agent, where it shows as any message sent does. */
	#goes = false;
	#held: readonly Held[] = [];
	#reading: LiveInterfaceReading = { kind: 'pending' };
	/** Whether a message that is a command, of the Agent's or for the person's own shell, goes as one. */
	readonly #runs: boolean;
	/** Sends a message to an Agent that is there. */
	readonly #send: (message: ConversationOutgoingMessage) => Promise<LiveSendResult>;
	/** What says of each what became of it, until that is known. */
	readonly #unsettled = new Set<Promise<LiveSendResult>>();

	constructor(
		driver: LiveDriver,
		{
			activity,
			changed,
			runs,
			send,
		}: {
			readonly activity: () => LiveConversationActivity;
			readonly changed: () => void;
			readonly runs: boolean;
			readonly send: (message: ConversationOutgoingMessage) => Promise<LiveSendResult>;
		},
	) {
		this.#activity = activity;
		this.#changed = changed;
		this.#driver = driver;
		this.#runs = runs;
		this.#send = send;
	}

	/** Whether what the person sends now waits here. */
	get holds(): boolean {
		return this.#activity() === 'opening' || this.#held.length > 0 || saysBusy(this.#reading);
	}

	/** Has `message` wait, answered once it went to the Agent or came back. */
	hold(message: ConversationOutgoingMessage): Promise<LiveSendResult> {
		if (this.#held.length === 0 && !this.#goes) this.#begun = false;
		const went = new Promise<LiveSendResult>((settle) => {
			this.#held = [...this.#held, { message, sentAt: Date.now(), settle }];
		});
		this.#unsettled.add(went);
		void went.then(() => this.#unsettled.delete(went));
		this.#changed();
		void this.#pass();
		return went;
	}

	/** Settles once all that waited here went or came back; null while nothing does. */
	sending(): Promise<unknown> | null {
		return this.#unsettled.size === 0 ? null : Promise.all(this.#unsettled);
	}

	/** Takes what the Session reads of the Agent's screen now. */
	read(reading: LiveInterfaceReading): void {
		this.#reading = reading;
		void this.#pass();
	}

	/** Takes what the Agent does now: one that exited takes nothing any more. */
	look(): void {
		if (this.#activity() === 'ended') this.#comeBack(this.#takeAll(), GONE);
		else void this.#pass();
	}

	/**
	 * Takes one that waits behind the first back for the person, into their input box for `edit`; null
	 * where none has this id.
	 */
	takeBack(messageId: string, edit: boolean): Promise<LiveActResult> | null {
		const one = this.#held.find(({ message }) => message.localId === messageId);
		if (one === undefined) return null;
		this.#held = this.#held.filter((held) => held !== one);
		if (edit) this.#driver.handBack([one.message.text], true);
		this.#changed();
		one.settle(DONE);
		return Promise.resolve(DONE);
	}

	/** Takes all of them back into the person's input box; null where the Agent has to stop too. */
	stop(): Promise<LiveActResult> | null {
		const held = this.#takeAll();
		if (held.length === 0) return null;
		this.#handBack(held, true);
		this.#changed();
		return this.#goes ? null : Promise.resolve(DONE);
	}

	/**
	 * How far the Agent is that the first waits for: starting, or asking the person something first;
	 * null where none waits, or the Agent is there.
	 */
	awaited(): ConversationSnapshot['awaited'] {
		if (this.#held.length === 0 || this.#begun || this.#takes()) return null;
		const starting =
			agentOutOfReach(this.#activity()) ||
			this.#reading.kind === 'pending' ||
			saysBusy(this.#reading);
		return starting ? 'starting' : 'asking';
	}

	/** `conversation` with the first that waits as its last turn, which starts with the Agent. */
	placed(conversation: AgentConversation): AgentConversation {
		const [first] = this.#held;
		if (first === undefined || this.#begun) return conversation;
		const { message, sentAt } = first;
		const { localId, text } = message;
		const turn = shownTurn(
			{
				answer: null,
				failure: null,
				kind: kindOf(text, this.#runs),
				localId,
				place: 'turn',
				run: null,
				sending: false,
				sentAt,
				text,
			},
			true,
		);
		return { ...conversation, entries: [...conversation.entries, { ...turn, ending: null }] };
	}

	/** Those that wait behind the first. */
	queued(): readonly QueuedMessage[] {
		const behind = this.#begun ? this.#held : this.#held.slice(1);
		return behind.map(({ message: { localId, text } }) => ({
			attachments: [],
			canEdit: true,
			canRemove: true,
			canSendNow: false,
			delivery: 'after-turn',
			id: localId,
			sending: null,
			text,
		}));
	}

	/** Gives back what still waits as the conversation ends. */
	dispose(): void {
		this.#handBack(this.#takeAll(), false);
	}

	/**
	 * Whether the Agent takes a message now. A screen nothing here can read leaves that to the Session,
	 * which waits for the input box a moment longer and says why where none comes.
	 */
	#takes(): boolean {
		if (agentOutOfReach(this.#activity())) return false;
		switch (this.#reading.kind) {
			case 'read':
				return this.#reading.surface.kind === 'main';
			case 'pending':
				return false;
			case 'none':
			case 'unknown':
				return true;
		}
	}

	/** Gives the Agent the first that waits once it takes one, and then the next. */
	async #pass(): Promise<void> {
		const [next] = this.#held;
		if (this.#goes || next === undefined || !this.#takes()) return;
		this.#begun = true;
		this.#goes = true;
		this.#held = this.#held.slice(1);
		const result = await this.#send(next.message);
		this.#goes = false;
		if (result.kind === 'refused') {
			this.#comeBack([next, ...this.#takeAll()], result);
			return;
		}
		next.settle(result);
		void this.#pass();
	}

	#takeAll(): readonly Held[] {
		const held = this.#held;
		this.#held = [];
		return held;
	}

	/** What sent each of `held` hears why it did not go, and puts it back into the person's input box. */
	#comeBack(held: readonly Held[], refused: LiveActResult): void {
		if (held.length === 0) return;
		this.#changed();
		settleAll(held, refused);
	}

	/** Puts `held` back into the person's input box as one text; `asked` where they asked for it. */
	#handBack(held: readonly Held[], asked: boolean): void {
		if (held.length === 0) return;
		this.#driver.handBack([held.map(({ message }) => message.text).reduce(joinedTexts)], asked);
		settleAll(held, DONE);
	}
}
