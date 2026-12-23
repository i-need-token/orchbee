/**
 * The record of days of use this computer's Clients share, which says when the one-time hint for a
 * star is due. What cannot be read or recorded answers false, so no hint shows.
 */
export interface WorkbenchStarHintRecord {
	/** Asks to be the one Client that shows the hint, which then counts as shown for good. */
	readonly claim: () => Promise<boolean>;
	/** Counts today, on which the person used the window, and answers whether the hint is due. */
	readonly count: () => Promise<boolean>;
}
