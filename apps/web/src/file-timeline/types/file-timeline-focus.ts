import type { TimelineTarget } from './timeline';

/** What the view around the section asks of it. */
export interface FileTimelineFocus {
	/** Moves the keys into the timeline. */
	focus(): void;
	/** Shows a target's timeline and pins it. */
	open(target: TimelineTarget): void;
}
