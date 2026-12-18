import type { ReactNode } from 'react';

/**
 * What the Agent draws itself, shown in a conversation's own place for it above what the Agent asks
 * of the person: a screen the conversation cannot show yet, which comes by itself and leaves by
 * itself; a list of the Agent's the person opened to pick from, which leaves once they have; and what
 * they opened to type to the Agent directly, which they close.
 */
export interface ConversationIsland {
	readonly kind: 'picking' | 'typing' | 'waiting';
	/** Where what shows comes from, as the place's heading, which assistive technology hears too. */
	readonly title: string;
	/** How the person takes it up with the keys, where it takes them only once they press on it. */
	readonly hint: string | null;
	/** What the button that hides the place says. */
	readonly collapseLabel: string;
	/** Hides the place; null where it leaves by itself. */
	readonly onCollapse: (() => void) | null;
	/**
	 * What the Agent draws, as the place shows it. `inputRequest` asks it to take the Agent's input and
	 * the keys: a number larger than the last asks again, and the one it starts with asks at once.
	 */
	readonly screen: (inputRequest: number) => ReactNode;
}

/** What the place lets the rest of the dock do with it. */
export interface IslandCardHandle {
	/** Gives what shows there the keys; false where the place cannot take them yet. */
	readonly focus: () => boolean;
}
