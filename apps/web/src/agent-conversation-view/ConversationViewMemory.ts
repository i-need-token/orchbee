import { ConversationDisclosure } from './ConversationDisclosure';
import type { ConversationListPlace } from './ConversationViewport';

/** A view that shows the conversation now, as the memory reads it. */
interface ShowingView {
	readonly disclosure: ConversationDisclosure;
	readonly place: () => ConversationListPlace;
}

/**
 * What the views of one conversation remember of where the person reads it, for as long as its
 * owner keeps it: what they opened and folded, and where they read, down to the line at the list's
 * top or its end. A view that shows the conversation after another, as one does once its Panel is
 * maximized or moved, or shows it again, starts where the other left it, even while that one still
 * shows. It holds nothing of what the conversation says.
 */
export class ConversationViewMemory {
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

	/**
	 * Follows a view while it shows the conversation, in place of any before it, until the returned
	 * function ends that and keeps what the view leaves.
	 */
	show(view: ShowingView): () => void {
		this.#showing = view;
		return () => {
			if (this.#showing !== view) return;
			this.#showing = null;
			this.#disclosure = view.disclosure;
			this.#place = view.place();
		};
	}
}
