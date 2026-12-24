import type { TabSelectionInput } from '../actions/tab-strip-action-contracts';
import type { TabModel } from './tab-model';

/** Chooses a Tab of a model as a press with its modifier keys asks. */
export function applyTabSelection(model: TabModel, { mode, tabId }: TabSelectionInput): void {
	switch (mode) {
		case 'add-range':
			model.addSelectionFromAnchorTo(tabId);
			break;
		case 'extend':
			model.extendSelectionTo(tabId);
			break;
		case 'replace':
			model.selectTab(tabId);
			break;
		case 'toggle':
			model.toggleSelected(tabId);
			break;
	}
}
