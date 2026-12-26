import { isFileTabInRow, type FileOverlayState } from '../model';
import type { FileOverlayStore } from './FileOverlayRegistry';

const ROWS = new WeakMap<FileOverlayStore, FileOverlayStore>();

/**
 * The overlay's own row of a Workspace whose files Panels show: the views this window alone holds,
 * the most recent of them in front, without the tabs that Panels show or docked rows hold. Its events go to the Workspace's
 * overlay, whose closes take only that row unless they name their tabs.
 */
export function projectFileOverlayRow(store: FileOverlayStore): FileOverlayStore {
	const known = ROWS.get(store);
	if (known !== undefined) return known;
	let source: FileOverlayState | null = null;
	let projected: FileOverlayState | null = null;
	const project = (state: FileOverlayState): FileOverlayState => {
		if (state !== source || projected === null) {
			source = state;
			projected = rowOf(state);
		}
		return projected;
	};
	const row: FileOverlayStore = {
		dispatch: store.dispatch,
		history: store.history,
		openings: store.openings,
		positions: store.positions,
		state: {
			getInitialState: () => rowOf(store.state.getInitialState()),
			getState: () => project(store.state.getState()),
			subscribe: (listener) =>
				store.state.subscribe((state, previous) => listener(project(state), rowOf(previous))),
		},
		views: store.views,
	};
	ROWS.set(store, row);
	return row;
}

function rowOf(state: FileOverlayState): FileOverlayState {
	const { tabs } = state;
	if (tabs.tabs.every(isFileTabInRow)) return state;
	// The sticky tabs lead the row, which the tabs that Panels show or docked rows hold follow.
	const row = tabs.tabs.filter(isFileTabInRow);
	const ids = new Set(row.map((tab) => tab.id));
	const kept = (id: string | null): string | null => (id !== null && ids.has(id) ? id : null);
	const recent = tabs.recent.filter((id) => ids.has(id));
	return {
		...state,
		tabs: {
			...tabs,
			activeId: kept(tabs.activeId) ?? recent[0] ?? null,
			anchorId: kept(tabs.anchorId),
			previewId: kept(tabs.previewId),
			recent,
			selected: tabs.selected.filter((id) => ids.has(id)),
			tabs: row,
		},
	};
}
