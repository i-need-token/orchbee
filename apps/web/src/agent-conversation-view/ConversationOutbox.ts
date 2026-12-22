import type { ConversationAttachment } from '../agent-conversation-model';
import type { ConversationOutgoingMessage } from './agent-conversation-view-ports';

/** What the input box does with a message taken back into it. */
export interface OutboxReturn {
	readonly text: string;
	readonly attachments: readonly ConversationAttachment[];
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
 * The messages one view sent that its Agent has not confirmed taking. The person can take one back
 * into the input box; it then leaves the conversation until the Agent's own copy of it arrives, which
 * shows as any message does, since the message did reach the Agent after all.
 */
export class ConversationOutbox {
	readonly #listeners = new Set<() => void>();
	readonly #sent = new Map<string, OutboxReturn>();
	#withdrawn: ReadonlySet<string> = NONE;
	#composer: OutboxComposer | null = null;

	/** The local ids of the messages taken back, the same set until one more is. */
	readonly withdrawn = (): ReadonlySet<string> => this.#withdrawn;

	readonly subscribe = (listener: () => void): (() => void) => {
		this.#listeners.add(listener);
		return () => {
			this.#listeners.delete(listener);
		};
	};

	/** Lets the view's input box take messages back; returns what stops it. */
	connect(composer: OutboxComposer): () => void {
		this.#composer = composer;
		return () => {
			if (this.#composer === composer) this.#composer = null;
		};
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
	 * Takes the message back into the input box: what was sent, or `text` where this view did not send
	 * it. False where no input box shows to take it, as after the view went.
	 */
	putBack(localId: string, text: string): boolean {
		const message = this.#sent.get(localId) ?? { attachments: [], text };
		this.withdraw(localId);
		this.#composer?.restore(message);
		return this.#composer !== null;
	}
}
