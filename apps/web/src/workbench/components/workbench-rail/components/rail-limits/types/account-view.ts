import type { LimitsAsking } from '../../../../../types/workbench-limits';
import type { LimitAccount } from '../model/limit-accounts';

/** An account as the rail's surfaces show it, with what a person can do about it there. */
export interface AccountView {
	readonly account: LimitAccount;
	/** What became of the last press on refresh. */
	readonly asking: LimitsAsking | undefined;
	/** Whether the rail shows the account. */
	readonly shown: boolean;
	/** Has the Agent's own command say it once; absent where it cannot. */
	readonly onAsk: (() => void) | undefined;
	/** Has the rail show the account, or hide it. */
	readonly onShow: () => void;
}
