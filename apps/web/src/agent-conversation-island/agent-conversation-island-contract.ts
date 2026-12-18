import type { ReactNode } from 'react';

/** A way the place's heading offers, as a button. */
export interface ConversationIslandWay {
	readonly label: string;
	readonly run: () => void;
	/** Whether it is under way, so that it takes no press until it ends. */
	readonly busy?: boolean | undefined;
}

/**
 * What the Agent draws itself, shown in a conversation's own place for it above what the Agent asks
 * of the person, and only once the person asks for it: a screen the Agent waits at that the
 * conversation cannot show as a card, which leaves once the Agent no longer waits; a screen it shows
 * that the conversation cannot show at all, as one a command opens, which leaves once it no longer
 * shows; what it showed last before it stopped; a screen Orchbee could not act on for them; a list of
 * the Agent's they opened to pick from, which leaves once they have; and what they opened to type to
 * the Agent directly, which they close. Until they ask, each of the first three shows as the place's
 * heading alone, with the ways to it.
 */
export interface ConversationIsland {
	readonly kind: 'picking' | 'typing' | 'waiting';
	/** Where what shows comes from, as the place's heading, which assistive technology hears too. */
	readonly title: string;
	/** The ways the heading offers, as to show what the Agent draws or to go to its terminal. */
	readonly ways: readonly ConversationIslandWay[];
	/** What the button that hides the place says. */
	readonly collapseLabel: string;
	/** Hides the place; null where it leaves by itself. */
	readonly onCollapse: (() => void) | null;
	/**
	 * What the Agent draws, as the place shows it, which takes the keys as it shows, since the person
	 * asked for it; null where only the heading shows. `inputRequest` asks it to take the Agent's
	 * input and the keys: a number larger than the last asks again.
	 */
	readonly screen: ((inputRequest: number) => ReactNode) | null;
}

/** What the place lets the rest of the dock do with it. */
export interface IslandCardHandle {
	/** Gives what shows there the keys, else the first of its ways; false where it cannot yet. */
	readonly focus: () => boolean;
}
