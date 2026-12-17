import { ClientWorkspaceViewSchema } from '@orchbee/workbench-client-protocol';

import {
	readWorkbenchShownAreas,
	resolveActiveTerminalPresentationId,
	type WorkbenchProjectWorkspaceRuntime,
	type WorkbenchShownArea,
	type WorkbenchWindowView,
} from '../../workbench';
import type { ServerClientViewOutcome, ServerClientViewSample } from '../server-workbench';

type WorkspaceView = Extract<
	ServerClientViewOutcome,
	{ readonly kind: 'workspace-view-read' }
>['workspace'];

/** The most terminal Panels of one Area's shown Tab a view names; any past them go unreported. */
const MAXIMUM_SHOWN_TERMINALS = 256;

const FLOATING_MODES = {
	expanded: 'expanded',
	pip: 'picture-in-picture',
	window: 'normal',
} as const;

/**
 * What this window shows of a Workspace, as a Client view read asks: the Tab each Area of Tabs shows,
 * where the keys are, how much of each Area a person sees, how the floating window stands, the File
 * Bar, and the page the window's Peek shows over it, which shows only over the Workspace shown and
 * reads unknown until Desktop named its page. What the mounted Workbench does not tell reads unknown.
 * Null for a Workspace the window does not list, and for a view the protocol would refuse.
 */
export function readServerWorkspaceView(
	runtime: WorkbenchProjectWorkspaceRuntime,
	workspaceId: string,
	view: ServerClientViewSample,
): WorkspaceView | null {
	const areas = readWorkbenchShownAreas(runtime, workspaceId);
	if (areas === null) return null;
	const { activeLocation } = runtime.getSnapshot();
	const shown = activeLocation.kind === 'workspace' && activeLocation.workspaceId === workspaceId;
	const window = runtime.readWindowView();
	const fileBarVisibility = shown ? (window?.fileBar.visibility ?? 'unknown') : 'hidden';
	const parsed = ClientWorkspaceViewSchema.safeParse({
		areas: shown ? areas.map((area) => areaView(area, window)) : [],
		fileBar: {
			followsPresentationId:
				fileBarVisibility === 'visible' ? resolveActiveTerminalPresentationId(runtime) : null,
			view: shown ? (window?.fileBar.view ?? 'unknown') : 'unknown',
			visibility: fileBarVisibility,
		},
		focus: focusOf(shown, window, areas, view.selection?.terminalContextId),
		peek: peekView(shown, window),
		shown,
		window: window === null ? null : { ...window.size, unit: 'pixel' },
		workbenchRevision: view.workbenchRevision,
		workspaceId,
	});
	return parsed.success ? parsed.data : null;
}

/** The page the window's Peek shows over the Workspace shown, by its content once Desktop named it. */
function peekView(shown: boolean, window: WorkbenchWindowView | null) {
	if (!shown) return { state: 'none' };
	if (window === null) return { state: 'unknown' };
	const { peek } = window;
	if (peek === null) return { state: 'none' };
	return peek.contentId === null
		? { state: 'unknown' }
		: { contentId: peek.contentId, state: 'shown' };
}

/** Where the keys are: in the File Bar, else in the Area the view names; nowhere in a Workspace not shown. */
function focusOf(
	shown: boolean,
	window: WorkbenchWindowView | null,
	areas: readonly WorkbenchShownArea[],
	keysArea: string | undefined,
) {
	if (!shown) return { kind: 'none' };
	if (window?.fileBar.focused === true) return { kind: 'file-bar' };
	return keysArea !== undefined && areas.some((area) => area.terminalContextId === keysArea)
		? { kind: 'area', terminalContextId: keysArea }
		: { kind: 'unknown' };
}

function areaView(area: WorkbenchShownArea, window: WorkbenchWindowView | null) {
	const { floating, terminalContextId } = area;
	return {
		focusedPanelId: area.focusedPanelId,
		maximized: window === null ? null : !floating && window.maximizedArea === terminalContextId,
		maximizedPanelId: area.maximizedPanelId,
		shownTabId: area.tabId,
		terminalContextId,
		// This window cannot tell which terminals it holds the input of.
		terminals: area.terminals
			.slice(0, MAXIMUM_SHOWN_TERMINALS)
			.map(({ panelId, presentationId }) => ({ holdsInput: null, panelId, presentationId })),
		visibility: visibility(area, window),
		...(floating ? { floating: floatingView(window, terminalContextId) } : {}),
	};
}

/**
 * How much of an Area a person sees: the Peek covers the docked layout and the floating window, which
 * covers the docked layout until it shrinks to picture in picture. A view this window alone holds
 * covers the floating window's Area while it shows in front of it.
 */
function visibility(area: WorkbenchShownArea, window: WorkbenchWindowView | null) {
	if (window === null) return 'unknown';
	const { floating, peek } = window;
	if (area.floating) {
		if (floating?.areaId !== area.terminalContextId) return 'unknown';
		return peek !== null || !floating.showsArea ? 'covered' : 'visible';
	}
	if (window.hiddenAreas.has(area.terminalContextId)) return 'hidden';
	const covered = peek !== null || (floating !== null && floating.mode !== 'pip');
	return covered ? 'covered' : 'visible';
}

/** How the floating window that holds the Area stands; a Workspace has one, so it stacks over none. */
function floatingView(window: WorkbenchWindowView | null, id: string) {
	const shown = window?.floating ?? null;
	return shown?.areaId === id
		? { bounds: shown.bounds, mode: FLOATING_MODES[shown.mode], stack: 0 }
		: { bounds: null, mode: 'unknown', stack: null };
}
