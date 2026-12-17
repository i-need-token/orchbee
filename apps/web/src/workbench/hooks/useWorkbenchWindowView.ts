import * as React from 'react';

import type { FileBarViewId } from '../../file-bar';
import type { WorkbenchFloatingAreaModes } from '../model/WorkbenchFloatingAreaModes';
import type { WorkbenchFloatingAreaPlaces } from '../model/WorkbenchFloatingAreaPlaces';
import type { WorkbenchHiddenDockedAreas } from '../model/WorkbenchHiddenDockedAreas';
import type { WorkbenchProjectWorkspaceRuntime } from '../model/WorkbenchProjectWorkspaceRuntime';
import type {
	WorkbenchFloatingWindowView,
	WorkbenchWindowBounds,
	WorkbenchWindowView,
} from '../model/workbench-window-view';

interface UseWorkbenchWindowViewOptions {
	/** Whether the File Bar is asked to show in the shown Workspace. */
	readonly fileBarShown: boolean;
	/** The view the File Bar shows while drawn, docked, over the terminal area or in its window. */
	readonly fileBarView: FileBarViewId | null;
	/** The Area of the shown Workspace's floating File Bar; null while it docks. */
	readonly floatingFileBarId: string | null;
	readonly hiddenDockedAreas: WorkbenchHiddenDockedAreas;
	readonly modes: WorkbenchFloatingAreaModes;
	/** The page the window's Peek shows now, by its content once Desktop named it; null for none. */
	readonly peekPage: () => { readonly contentId: string | null } | null;
	readonly places: WorkbenchFloatingAreaPlaces;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
}

/**
 * Lets a read of the window learn what the mounted Workbench draws of the shown Workspace, as it
 * draws it when the read asks: the floating windows where they stand and how they stack, the docked
 * Areas it keeps out of view, the File Bar, and whether the Peek shows a page over them.
 */
export function useWorkbenchWindowView({
	fileBarShown,
	fileBarView,
	floatingFileBarId,
	hiddenDockedAreas,
	modes,
	peekPage,
	places,
	runtime,
}: UseWorkbenchWindowViewOptions): void {
	React.useLayoutEffect(
		() =>
			runtime.bindWindowView(
				(): WorkbenchWindowView => ({
					fileBar: {
						focused: fileBarFocused(),
						visibility: fileBarVisibility(
							fileBarView !== null,
							fileBarShown && hiddenDockedAreas.maximized() === null,
						),
						view: fileBarView,
					},
					floating: floatingWindows(runtime, modes, places, floatingFileBarId),
					hiddenAreas: hiddenDockedAreas.getSnapshot(),
					maximizedArea: hiddenDockedAreas.maximized(),
					overArea: hiddenDockedAreas.over(),
					peek: peekPage(),
					size: {
						height: Math.round(globalThis.innerHeight),
						width: Math.round(globalThis.innerWidth),
					},
				}),
			),
		[
			fileBarShown,
			fileBarView,
			floatingFileBarId,
			hiddenDockedAreas,
			modes,
			peekPage,
			places,
			runtime,
		],
	);
}

/**
 * The File Bar drawn; asked for where no Area is maximized, which leaves it out for want of room; or
 * not drawn at all.
 */
function fileBarVisibility(drawn: boolean, roomless: boolean): 'folded' | 'hidden' | 'visible' {
	if (drawn) return 'visible';
	return roomless ? 'folded' : 'hidden';
}

/** Whether the keys are in the File Bar. */
function fileBarFocused(): boolean {
	const focused = globalThis.document?.activeElement ?? null;
	if (focused === null) return false;
	return focused.closest('[data-workbench-focus-region="file-bar"]') !== null;
}

/**
 * The shown Workspace's floating windows, the File Bar's last, from the lowest to the topmost: by
 * their places, and one with no place yet above them all.
 */
function floatingWindows(
	runtime: WorkbenchProjectWorkspaceRuntime,
	modes: WorkbenchFloatingAreaModes,
	places: WorkbenchFloatingAreaPlaces,
	floatingFileBarId: string | null,
): ReadonlyMap<string, WorkbenchFloatingWindowView> {
	const { activeLocation, workspaces } = runtime.getSnapshot();
	const workspace =
		activeLocation.kind === 'workspace'
			? workspaces.find(({ id }) => id === activeLocation.workspaceId)
			: undefined;
	const ids = [
		...(workspace?.floatingTerminalContextIds ?? []),
		...(floatingFileBarId === null ? [] : [floatingFileBarId]),
	];
	const placed = places.getSnapshot().map(({ id }) => id);
	const order = [
		...placed.filter((id) => ids.includes(id)),
		...ids.filter((id) => !placed.includes(id)),
	];
	const drawn = new Map<string, WorkbenchWindowBounds>();
	for (const element of globalThis.document?.querySelectorAll(
		'[data-slot="workbench-floating-window"]',
	) ?? []) {
		const id = element.getAttribute('data-floating-window-id');
		const { height, left, top, width } = element.getBoundingClientRect();
		if (id !== null && width >= 1 && height >= 1) {
			drawn.set(id, {
				height: Math.round(height),
				width: Math.round(width),
				x: Math.round(left),
				y: Math.round(top),
			});
		}
	}
	return new Map(
		order.map((id, stack) => {
			const mode = modes.modeOf(id);
			return [id, { bounds: mode === 'pip' ? null : (drawn.get(id) ?? null), mode, stack }];
		}),
	);
}
