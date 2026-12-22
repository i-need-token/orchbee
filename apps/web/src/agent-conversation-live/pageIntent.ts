import type { AgentPageStep } from '../agent-conversation-model';
import type { LiveInterfaceIntent } from './live-interface-contract';

/** What the person does on a page of the Agent's that one intent does there. */
type PageAct = Exclude<AgentPageStep, { readonly kind: 'go-back' }>;

/** What the person does on a page of the Agent's, as Orchbee does it there. */
export function pageIntent(step: PageAct): LiveInterfaceIntent {
	switch (step.kind) {
		case 'close':
			return { kind: 'close-page' };
		case 'fill':
			return { field: step.field, kind: 'fill-field', page: step.page, text: step.text };
		case 'press':
			return { key: step.key, kind: 'press-key', page: step.page, row: step.row };
		case 'tab':
			return { kind: 'open-tab', page: step.page, tab: step.tab };
	}
}
