import { ConversationDisclosure } from './ConversationDisclosure';
import { ConversationOutbox } from './ConversationOutbox';
import type { ConversationListPlace } from './ConversationViewport';
import type { ChangesPlace } from './ShownChanges';

/** A view that shows the conversation now, as the memory reads it. */
interface ShowingView {
	readonly changes: () => ChangesPlace | null;
	readonly disclosure: ConversationDisclosure;
	readonly place: () => ConversationListPlace;
}

/**
 * What the views of one conversation remember of where the person reads it, for as long as its
 * owner keeps it: what they opened and folded, where they read, down to the line at the list's top
 * or its end, and which changes they look at. A view that shows the conversation after another, as one
 * does once its Panel is maximized or moved, or shows it again, starts where the other left it, even
 * while that one still shows, and has what the other sent that comes back. It holds nothing else of
 * what the conversation says.
 */
export class ConversationViewMemory {
	/** What the views sent, for the input box that shows to take back what did not go. */
	readonly outbox = new ConversationOutbox();
	#changes: ChangesPlace | null = null;
	#disclosure: ConversationDisclosure | null = null;
	#place: ConversationListPlace | null = null;
	#showing: ShowingView | null = null;

	/**
	 * What the person opened and folded, as the view that shows now has it or the last one left it,
	 * for a new view to own.
	 */
	disclosure(): ConversationDisclosure {
		return (this.#showing?.disclosure ?? this.#disclosure)?.copy() ?? new ConversationDisclosure();
	}

	/** Where the view that shows now shows, or the last one left the list; null for none yet. */
	place(): ConversationListPlace | null {
		return this.#showing?.place() ?? this.#place;
	}

	/** The changes the view that shows now shows, or the last one left open; null for none. */
	changes(): ChangesPlace | null {
		return this.#showing === null ? this.#changes : this.#showing.changes();
	}

	/**
	 * Follows a view while it shows the conversation, in place of any before it, until the returned
	 * function ends that and keeps what the view leaves.
	 */
	show(view: ShowingView): () => void {
		this.#showing = view;
		return () => {
			if (this.#showing !== view) return;
			this.#showing = null;
			this.#changes = view.changes();
			this.#disclosure = view.disclosure;
			this.#place = view.place();
		};
	}
}

/**
 * Where the views of a conversation keep what they remember of where the person reads it and of what
 * they sent, which their owner keeps for as long as it keeps the conversation.
 */
export interface ConversationViewKeep {
	/** What the conversation's views remember, which `make` makes the first time a view asks. */
	remembered(make: () => ConversationViewMemory): ConversationViewMemory;
}
