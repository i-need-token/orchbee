import type { ClosedFileTab, FileOverlayEvent, FileTab } from '../model';
import type { FileOverlayStore } from './FileOverlayRegistry';

/** What closing tabs asks of the content behind them; whoever shows the content answers. */
export interface FileTabContentPort {
	/** Drops these tabs' edits after Don't Save, so the content matches the disk again. */
	readonly revert: (tabs: readonly FileTab[]) => void;
	/**
	 * Saves these tabs' edits after Save All and resolves with the ids of the tabs that failed, having
	 * told the person why; those tabs stay open.
	 */
	readonly save: (tabs: readonly FileTab[]) => Promise<readonly string[]>;
}

/** What running the overlay's effects needs from the Workbench around it. */
interface FileOverlayEffectPorts {
	readonly content: FileTabContentPort;
	/**
	 * The keys the active tab's content holds, as what gives them to the tab shown next, or back once
	 * no tab is left; null while something else holds them. Read before each event, since a tab's
	 * content loses them as it goes, or as the next tab's loads.
	 */
	readonly contentKeys: (store: FileOverlayStore) => (() => void) | null;
	/** Gives the current terminal the keys, as dismissing the open overlay does. */
	readonly focusTerminal: () => void;
	/** Opens closed files that Panels showed as contents of the Workspace again, one after another. */
	readonly reopen: (tabs: readonly ClosedFileTab[]) => void;
}

/**
 * Applies an event to a Workspace's overlay and runs the effects it returns. A tab that takes the
 * active one's place, as it closes or another activates, takes the keys its content held, as VS
 * Code's editors do. A save's outcome returns to the same overlay, whichever Workspace shows by then;
 * a save that rejects saved nothing, so its tabs stay open.
 */
export function dispatchFileOverlayEvent(
	store: FileOverlayStore,
	event: FileOverlayEvent,
	ports: FileOverlayEffectPorts,
): void {
	const { activeId } = store.state.getState().tabs;
	const giveKeys = ports.contentKeys(store);
	const effects = store.dispatch(event);
	if (store.state.getState().tabs.activeId !== activeId) giveKeys?.();
	for (const effect of effects) {
		switch (effect.kind) {
			case 'focus-terminal':
				ports.focusTerminal();
				break;
			case 'open':
				ports.reopen(effect.tabs);
				break;
			case 'revert':
				ports.content.revert(effect.tabs);
				break;
			case 'save': {
				const ids = effect.tabs.map((tab) => tab.id);
				void ports.content
					.save(effect.tabs)
					.catch(() => ids)
					.then((failedIds) => {
						dispatchFileOverlayEvent(store, { failedIds, type: 'close-saved' }, ports);
					});
				break;
			}
		}
	}
}
