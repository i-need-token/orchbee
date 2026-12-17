import * as React from 'react';

import type { FileBarViewId } from '../../file-bar';
import type { WorkbenchFloatingWindows } from '../model/WorkbenchFloatingWindows';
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
	/** The view the File Bar shows while drawn, docked or over the terminal area. */
	readonly fileBarView: FileBarViewId | null;
	readonly floatingWindows: WorkbenchFloatingWindows;
	readonly hiddenDockedAreas: WorkbenchHiddenDockedAreas;
	/** The page the window's Peek shows now, by its content once Desktop named it; null for none. */
	readonly peekPage: () => { readonly contentId: string | null } | null;
	readonly runtime: WorkbenchProjectWorkspaceRuntime;
}

/**
 * Lets a read of the window learn what the mounted Workbench draws of the shown Workspace, as it
 * draws it when the read asks: the floating window where it stands, the docked Areas it keeps out of
 * view, the File Bar, and whether the Peek shows a page over them.
 */
export function useWorkbenchWindowView({
	fileBarShown,
	fileBarView,
	floatingWindows,
	hiddenDockedAreas,
	peekPage,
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
					floating: floatingWindow(runtime, floatingWindows),
					hiddenAreas: hiddenDockedAreas.getSnapshot(),
					maximizedArea: hiddenDockedAreas.maximized(),
					peek: peekPage(),
					size: {
						height: Math.round(globalThis.innerHeight),
						width: Math.round(globalThis.innerWidth),
					},
				}),
			),
		[fileBarShown, fileBarView, floatingWindows, hiddenDockedAreas, peekPage, runtime],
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

/** The shown Workspace's floating window; null while it holds no Area of Tabs. */
function floatingWindow(
	runtime: WorkbenchProjectWorkspaceRuntime,
	floatingWindows: WorkbenchFloatingWindows,
): WorkbenchFloatingWindowView | null {
	const { activeLocation } = runtime.getSnapshot();
	if (activeLocation.kind !== 'workspace') return null;
	const { areaId, mode } = floatingWindows.of(activeLocation.workspaceId);
	if (areaId === null) return null;
	if (mode.kind !== 'open') return { areaId, bounds: null, mode: 'pip', showsArea: false };
	return {
		areaId,
		bounds: frameBounds(),
		mode: mode.tier === 'full' ? 'expanded' : 'window',
		showsArea: floatingWindows.showsArea(areaId),
	};
}

/** Where the floating window's frame stands; null while it is not drawn. */
function frameBounds(): WorkbenchWindowBounds | null {
	const box = globalThis.document
		?.querySelector('[data-slot="floating-frame"]')
		?.getBoundingClientRect();
	if (box === undefined || box.width < 1 || box.height < 1) return null;
	return {
		height: Math.round(box.height),
		width: Math.round(box.width),
		x: Math.round(box.left),
		y: Math.round(box.top),
	};
}
