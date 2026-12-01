import { useLayoutEffect } from 'react';

import type {
	CodeEditorSelectionChange,
	CodeEditorTextHandle,
} from '../../../../../../../../../../../code-editor';
import { useFileOverlayHostContents } from '../../../../../../../contexts/file-overlay-host-store';

/**
 * Tells the Workspace's history where the active tab's editor is, from when the editor shows the
 * tab's text. Where it stands before it goes where an open asked is no place the person got to.
 */
export function useFileTabPlaces(
	editor: CodeEditorTextHandle | null,
	tabId: string,
	shows: boolean,
): void {
	const store = useFileOverlayHostContents()?.store ?? null;
	// After the view's own effects, which show the text and restore its view state, so that neither
	// counts as a move.
	useLayoutEffect(() => {
		if (editor === null || store === null || !shows) return undefined;
		const { history, openings } = store;
		let asked = openings.selection(tabId) !== null;
		const report = (change: CodeEditorSelectionChange): void => {
			const selection = editor.selection();
			if (!asked && selection !== null) history.selected(tabId, selection, change);
		};
		const stopSelection = editor.subscribeSelection(report);
		const stopOpenings = openings.subscribe(() => {
			const went = asked;
			asked = openings.selection(tabId) !== null;
			if (went && !asked) report('other');
		});
		report('other');
		return () => {
			stopSelection();
			stopOpenings();
		};
	}, [editor, shows, store, tabId]);
}
