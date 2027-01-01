import type { ActionResult } from '@orchbee/actions';

import type { WorkbenchAuthority, WorkbenchFileContentOpened } from '../types/workbench-authority';
import {
	UNCANCELLED,
	type PanelPlace,
	type PlacedFileContent,
} from './workbench-file-content-places';

interface StandFileBesideOptions {
	/** Moves a content; absent where the authority moves none. */
	readonly changeAreas: WorkbenchAuthority['changeAreas'];
	/** The content that shows the view already; null where none does. */
	readonly existing: PlacedFileContent | null;
	/** Opens the view as a new content, in a new Panel on that side of the Panel named. */
	readonly open: (
		destination: PanelPlace & { readonly direction: 'right'; readonly kind: 'split' },
	) => Promise<ActionResult<WorkbenchFileContentOpened>>;
	/** The Panel the view stands beside. */
	readonly source: PanelPlace;
}

/**
 * Has a file view stand right of a Panel, in its Tab. The Workspace has at most one content of a view,
 * so one in that Tab already stays where it is, one elsewhere moves, and else a new one opens, each
 * by one change of the Session's, so that no Tab shows for it on the way. `refused` where nothing
 * changed, as where the Session splits no Panel for a file, or not that one: the view then shows as it
 * would without a side. `failed` where a new content may have opened or not, so nothing asks again.
 */
export async function standFileBeside({
	changeAreas,
	existing,
	open,
	source,
}: StandFileBesideOptions): Promise<PlacedFileContent | 'failed' | 'refused'> {
	if (existing === null) {
		const opened = await open({ ...source, direction: 'right', kind: 'split' });
		if (opened.kind === 'blocked' || opened.kind === 'unsupported') return 'refused';
		if (opened.kind !== 'completed' || opened.value === undefined) return 'failed';
		const { contentId, panelId, tabId, terminalContextId } = opened.value;
		return { contentId, place: { panelId, tabId, terminalContextId } };
	}
	const { contentId, place } = existing;
	if (place.terminalContextId === source.terminalContextId && place.tabId === source.tabId) {
		return existing;
	}
	const moved = await changeAreas?.(UNCANCELLED, {
		...place,
		contentId,
		destination: {
			direction: 'right',
			kind: 'split',
			tabId: source.tabId,
			targetPanelId: source.panelId,
			terminalContextId: source.terminalContextId,
		},
		type: 'content-move',
	});
	if (moved?.kind !== 'completed' || moved.value === undefined) return 'refused';
	const { panelId, tabId, terminalContextId } = moved.value;
	return panelId === undefined || tabId === undefined
		? 'refused'
		: { contentId, place: { panelId, tabId, terminalContextId } };
}
