import type { FileOverlayStore, FileTab } from '../../file-overlay';

/**
 * Resolves once no close of the overlay's tabs waits for its save question: true where it left none of
 * the tabs it was asked for, false where the person cancelled or a save failed.
 */
export function fileTabCloseSettled(
	{ state }: FileOverlayStore,
	isLeft: (tab: FileTab) => boolean,
): Promise<boolean> {
	return new Promise((resolve) => {
		const settled = (): boolean => {
			const { pendingClose, tabs } = state.getState().tabs;
			if (pendingClose !== null) return false;
			resolve(!tabs.some(isLeft));
			return true;
		};
		if (settled()) return;
		const stop = state.subscribe(() => {
			if (settled()) stop();
		});
	});
}
