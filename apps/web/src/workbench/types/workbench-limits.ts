import type { WorkbenchSidebarLimits } from '../../workbench-layout-storage';
import type { UsageOutcome, WorkbenchPlacement } from './workbench-usage';

type UsageAnswer = Extract<UsageOutcome, { readonly kind: 'answered' }>['answer'];
type AccountLimits = Extract<UsageAnswer, { readonly kind: 'limits' }>['limits'];

/** What the Agents of one machine were last told of the accounts they use. */
export interface MachineLimits {
	readonly machine: WorkbenchPlacement;
	readonly report: AccountLimits;
}

/** One account as its machine names it. */
export type LimitsAccount = AccountLimits['accounts'][number];

/** What became of a person's press on refresh: the Agent is at it, or it said nothing new. */
export type LimitsAsking =
	| { readonly kind: 'asking' }
	| {
			readonly kind: 'refused';
			/** When it was, in Unix milliseconds. */
			readonly at: number;
			readonly reason: Extract<UsageAnswer, { readonly kind: 'refused' }>['reason'];
			/** When a press may ask again, in Unix milliseconds; at once where it is not said. */
			readonly until?: number | undefined;
	  };

export interface WorkbenchLimitsSnapshot {
	/** This computer first. */
	readonly machines: readonly MachineLimits[];
	/** By the keys of the accounts. */
	readonly asked: ReadonlyMap<string, LimitsAsking>;
}

/** What the plans of the person's accounts still allow, as the Agents on all their machines know. */
export interface WorkbenchLimits {
	readonly getSnapshot: () => WorkbenchLimitsSnapshot;
	readonly subscribe: (listener: () => void) => () => void;
	/** Reads what the machines know by now, for a person who looks at all of it. */
	readonly look: () => void;
	/** Has the Agent's own command say it once, for a press of the person's. */
	readonly ask: (machine: WorkbenchPlacement, account: LimitsAccount) => void;
}

/** The limits as the Sidebar shows them, where the Session's machines are asked for them. */
export interface WorkbenchLimitsView {
	readonly choice: WorkbenchSidebarLimits;
	readonly limits: WorkbenchLimits;
	readonly onChoose: (choice: WorkbenchSidebarLimits) => void;
	/** Opens the usage page of the Workspace on screen. */
	readonly onOpenUsage: () => void;
}
