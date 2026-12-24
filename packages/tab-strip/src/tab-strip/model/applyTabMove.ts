import type { TabMoveInput } from '../actions/tab-strip-action-contracts';
import type { TabModel } from './tab-model';

/** Moves a Tab of a model as the commands that step it along its row ask. */
export function applyTabMove(model: TabModel, { direction, tabId }: TabMoveInput): void {
	switch (direction) {
		case 'first':
			model.moveTabFirst(tabId);
			break;
		case 'last':
			model.moveTabLast(tabId);
			break;
		case 'next':
			model.shiftTabRelative(tabId, 1);
			break;
		case 'previous':
			model.shiftTabRelative(tabId, -1);
			break;
	}
}
