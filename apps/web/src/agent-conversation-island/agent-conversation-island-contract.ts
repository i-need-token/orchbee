import type { ReactNode } from 'react';

/**
 * The Agent's own terminal shown in a conversation, above what the Agent asks of the person: for a
 * screen the conversation cannot show, where it appears as a card by itself and leaves by itself;
 * for a list of the Agent's they opened to pick from, which leaves once they have; and for them to
 * type to the Agent in, which they open and close.
 */
export interface ConversationIsland {
	readonly kind: 'picking' | 'typing' | 'waiting';
	/** What the card is called, which assistive technology hears. */
	readonly title: string;
	/** What the button that hides the card says. */
	readonly collapseLabel: string;
	/** Hides the card; null where it leaves by itself. */
	readonly onCollapse: (() => void) | null;
	/**
	 * The terminal as the card shows it. `inputRequest` asks it to take the terminal's input and the
	 * keys: a number larger than the last asks again, and the one it starts with asks at once.
	 */
	readonly screen: (inputRequest: number) => ReactNode;
}

/** What the card lets the rest of the dock do with it. */
export interface IslandCardHandle {
	/** Gives the terminal the keys, which takes its input; false where the card cannot take them yet. */
	readonly focus: () => boolean;
}
