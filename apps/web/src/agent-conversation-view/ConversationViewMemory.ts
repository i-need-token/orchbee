import type { ConversationContent } from '../agent-conversation-model';
import { ConversationDisclosure } from './ConversationDisclosure';
import type { LinkedConversationState } from './ConversationLinks';
import { ConversationOutbox } from './ConversationOutbox';
import type { ConversationListPlace } from './ConversationViewport';
import type { ChangesCardPlace } from './ShownChanges';

/**
 * What a view read for what it has in sight that the conversation itself does not hold, for the view
 * after it to show in its first frame.
 */
export interface ConversationSight {
	/** The texts of the conversation that are read once they show, by the tokens that name them. */
	readonly contents: ReadonlyMap<string, ConversationContent>;
	/** Whether each name of a file that the messages write names one. */
	readonly files: ReadonlyMap<string, boolean>;
	/** What the open cards show of the conversations they link to, by those conversations' ids. */
	readonly links: ReadonlyMap<string, LinkedConversationState>;
	/** The pictures on the Agent's computer, by `pictureReference`. */
	readonly pictures: ReadonlyMap<string, ConversationContent>;
}

/** A view that shows the conversation now, as the memory reads it. */
interface ShowingView {
	readonly changes: () => ChangesCardPlace | null;
	readonly disclosure: ConversationDisclosure;
	readonly place: () => ConversationListPlace;
	readonly sight: () => ConversationSight;
}

/**
 * What the views of one conversation remember of where the person reads it, for as long as its
 * owner keeps it: what they opened and folded, where they read, down to the line at the list's top
 * or its end, and the card of changes they have open. A view that shows the conversation after another, as one
 * does once its Panel is maximized or moved, or shows it again, starts where the other left it, even
 * while that one still shows, and has what the other sent that comes back. It holds nothing else of
 * what the conversation says.
 */
export class ConversationViewMemory {
	/** What the views sent, for the input box that shows to take back what did not go. */
	readonly outbox = new ConversationOutbox();
	#changes: ChangesCardPlace | null = null;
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

	/** The entry the person reads further up in the conversation; null where they read at its end. */
	reads(): string | null {
		const place = this.place();
		return place?.kind === 'row' ? place.entry : null;
	}

	/** What the view that shows now has in sight; null while none does. */
	sight(): ConversationSight | null {
		return this.#showing?.sight() ?? null;
	}

	/** The card of changes the view that shows now has open, or the last one left so; null for none. */
	changes(): ChangesCardPlace | null {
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
	/**
	 * What the last view had in sight, which it leaves here as it goes; null for nothing, and absent
	 * where nothing keeps it.
	 */
	readonly sight?:
		| { left(): ConversationSight | null; leave(sight: ConversationSight): void }
		| undefined;
}
