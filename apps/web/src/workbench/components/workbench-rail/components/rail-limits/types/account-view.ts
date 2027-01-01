import type { LimitsAsking } from '../../../../../types/workbench-limits';
import type { LimitAccount } from '../model/limit-accounts';

/** An account as the rail's surfaces show it, with what a person can do about it there. */
export interface AccountView {
	readonly account: LimitAccount;
	/** Whether its Agent has no other account on its machine, and so is name enough for it. */
	readonly alone: boolean;
	/** What became of the last press on refresh. */
	readonly asking: LimitsAsking | undefined;
	/** Whether it has a ring of its own in the rail. */
	readonly shown: boolean;
	/** Has the Agent's own command say it once; absent where it cannot. */
	readonly onAsk: (() => void) | undefined;
	/** Has the rail show its ring, or hide it. */
	readonly onShow: () => void;
}
