import {
	joinedTexts,
	type ConversationAttachment,
	type ConversationSendMode,
} from '../agent-conversation-model';
import type {
	ConversationActionResult,
	ConversationOutgoingMessage,
} from './agent-conversation-view-ports';

/** Why a message did not go, and how the person had sent it. */
interface OutboxRefusal {
	readonly mode: ConversationSendMode | null;
	readonly result: Extract<ConversationActionResult, { readonly kind: 'failed' }>;
}

/** What the input box does with a message taken back into it. */
export interface OutboxReturn {
	readonly text: string;
	readonly attachments: readonly ConversationAttachment[];
	/** Why it did not go, for the box to say; null for one the person took back. */
	readonly refusal: OutboxRefusal | null;
}

/** What a view's input box lets the conversation's messages do with it. */
interface OutboxComposer {
	/** Puts a message taken back before what the box holds, a blank line between them. */
	readonly restore: (message: OutboxReturn) => void;
	/** Sends a text as a message of its own, which leaves what the box holds as it is. */
	readonly send: (text: string) => void;
}

const NONE: ReadonlySet<string> = new Set();

/**
 * The messages a conversation's views sent that its Agent has not confirmed taking. The person can
 * take one back into the input box; it then leaves the conversation until the Agent's own copy of it
 * arrives, which shows as any message does, since the message did reach the Agent after all. One that
 * comes back while no input box shows waits for the next that does.
 */
export class ConversationOutbox {
	readonly #listeners = new Set<() => void>();
	readonly #sent = new Map<string, Pick<OutboxReturn, 'attachments' | 'text'>>();
	#withdrawn: ReadonlySet<string> = NONE;
	#composer: OutboxComposer | null = null;
	#waiting: readonly OutboxReturn[] = [];

	/** The local ids of the messages taken back, the same set until one more is. */
	readonly withdrawn = (): ReadonlySet<string> => this.#withdrawn;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Lets an input box that shows take messages back; returns what stops it. */
	connect(composer: OutboxComposer): () => void {
		this.#composer = composer;
		const waiting = this.#waiting;
		this.#waiting = [];
		for (const message of waiting) composer.restore(message);
		return () => {
			if (this.#composer === composer) this.#composer = null;
		};
	}

	/**
	 * Takes the texts that wait for an input box, as one that shows would hold them, for one of another
	 * view to hold; blank for none.
	 */
	takeWaiting(): string {
		const waiting = this.#waiting;
		this.#waiting = [];
		return waiting.reduce((held, { text }) => joinedTexts(text, held), '');
	}

	/** Keeps what was sent, to put it back as it was. */
	sent(message: ConversationOutgoingMessage): void {
		this.#sent.set(message.localId, { attachments: message.attachments, text: message.text });
	}

	/** Sends a text the conversation offers the person to send, as the input box sends what it holds. */
	send(text: string): void {
		this.#composer?.send(text);
	}

	/** Takes the message back out of the conversation, without changing the input box. */
	withdraw(localId: string): void {
		if (this.#withdrawn.has(localId)) return;
		this.#withdrawn = new Set([...this.#withdrawn, localId]);
		for (const listener of this.#listeners) listener();
	}

	/**
	 * Takes the message back into the input box: what was sent, or `text` where no view here sent it,
	 * with the refusal that brings it back, where one does.
	 */
	putBack(localId: string, text: string, refusal: OutboxRefusal | null = null): void {
		const sent = this.#sent.get(localId) ?? { attachments: [], text };
		const message = { ...sent, refusal };
		this.withdraw(localId);
		if (this.#composer === null) this.#waiting = [...this.#waiting, message];
		else this.#composer.restore(message);
	}
}
