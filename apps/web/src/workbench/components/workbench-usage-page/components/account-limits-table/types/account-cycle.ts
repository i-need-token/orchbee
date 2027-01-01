/** A cycle of an account, which the page can show alone. */
export interface AccountCycle {
	/** The key of the account. */
	readonly account: string;
	readonly window: 'long' | 'short';
}
