import type { ContextFace } from '../../../utils/usage-labels';

/** What the bar's button of the Agent's usage shows. */
export interface UsageShown {
	/** How much of its context the conversation takes; null where the Agent does not tell. */
	readonly context: ContextFace | null;
	/** How much of the person's quota is used; null while plenty is left, or none is told. */
	readonly quota: string | null;
	/** Whether the context is nearly full. */
	readonly warning: boolean;
}
