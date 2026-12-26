import type { WorkbenchLayoutStop } from '../model/resolveWorkbenchAreaFocusTarget';
import type { WorkbenchFocusRegion } from '../model/resolveWorkbenchFocusTarget';

/**
 * A surface that keeps the keys while it is open. Monaco presents some of a code editor's own
 * widgets as dialogs, such as its find box, and keeps them after they close; they are part of
 * their editor.
 */
const WORKBENCH_EXCLUSIVE_FOCUS_SURFACE_SELECTOR =
	'[data-workbench-keyboard-capture="true"], [role="dialog"]:not(.monaco-editor [role="dialog"]), [role="menu"], [data-slot="dialog-content"], [data-slot="alert-dialog-content"], [data-slot="context-menu-content"], [data-slot="dropdown-menu-content"]';

/** The surface whose rows run focus Actions, which act once it has closed and given focus back. */
const WORKBENCH_COMMAND_SURFACE_SELECTOR = '[data-workbench-command-surface="true"]';
const TERMINAL_VIEWPORT_SELECTOR = '[data-slot="workbench-terminal-viewport"]';
/** The Peek, which lies over the terminal area and which the region cycle counts as it. */
const WEB_PEEK_SELECTOR = '[data-slot="workbench-web-peek-layer"]';

/** An element that takes typed text or keys of its own: a text field, a select, editable content. */
const TEXT_ENTRY_SELECTOR = [
	'input:not([type="button"]):not([type="checkbox"]):not([type="color"]):not([type="file"]):not([type="image"]):not([type="radio"]):not([type="range"]):not([type="reset"]):not([type="submit"])',
	'select',
	'textarea',
	'[contenteditable]:not([contenteditable="false"])',
].join(', ');

export function resolveWorkbenchFocusRegionFromTarget(
	target: EventTarget | null,
): WorkbenchFocusRegion | null {
	if (!(target instanceof Element)) return null;
	const region = target.closest<HTMLElement>('[data-workbench-focus-region]')?.dataset[
		'workbenchFocusRegion'
	];
	return region === 'terminal' ||
		region === 'tab-strip' ||
		region === 'sidebar' ||
		region === 'file-bar' ||
		region === 'file-overlay'
		? region
		: null;
}

/** The floating window's Area of Tabs that holds `target`, its Tab row included, by its context. */
export function resolveWorkbenchFloatingAreaFromTarget(target: EventTarget | null): string | null {
	if (!(target instanceof Element)) return null;
	return (
		target
			.closest('[data-slot="workbench-floating-area"]')
			?.getAttribute('data-terminal-context-id') ?? null
	);
}

/** Whether `target` is in a Tab row, docked or the floating window's. */
export function isWorkbenchTabRowTarget(target: EventTarget | null): boolean {
	return (
		target instanceof Element &&
		target.closest(
			'[data-slot="workbench-tab-bar"], [data-slot="workbench-floating-window-row"]',
		) !== null
	);
}

/**
 * The Area of Tabs whose Tab row holds `target`, docked or floating, and the Tab it stands on; null
 * on the row's other controls, such as a group's name or the New Tab button.
 */
export function resolveWorkbenchTabRowFocus(
	target: EventTarget | null,
): { readonly tabId: string | null; readonly terminalContextId: string } | null {
	if (!(target instanceof Element)) return null;
	const row = target.closest(
		'[data-slot="workbench-tab-bar"], [data-slot="workbench-floating-tab-bar"]',
	);
	const terminalContextId =
		row === null
			? null
			: (resolveWorkbenchDockedAreaFromTarget(row) ?? resolveWorkbenchFloatingAreaFromTarget(row));
	if (row === null || terminalContextId === null) return null;
	const tab = target.closest('[data-tab-id]');
	return {
		tabId: tab !== null && row.contains(tab) ? tab.getAttribute('data-tab-id') : null,
		terminalContextId,
	};
}

/** The docked Area of Tabs that holds `target`, its Tab row included, by its context. */
export function resolveWorkbenchDockedAreaFromTarget(target: EventTarget | null): string | null {
	if (!(target instanceof Element)) return null;
	return (
		target
			.closest('[data-slot="workbench-docked-area"]')
			?.getAttribute('data-terminal-context-id') ?? null
	);
}

/**
 * The docked Area of Tabs at a point of the window, under whatever lies over it, by its context, and
 * the Panel there, null on the Area's Tab row; null where no such Area is.
 */
export function resolveWorkbenchDockedPanelAt(
	root: DocumentOrShadowRoot,
	{ x, y }: { readonly x: number; readonly y: number },
): { readonly panelId: string | null; readonly terminalContextId: string } | null {
	for (const element of root.elementsFromPoint(x, y)) {
		const terminalContextId = resolveWorkbenchDockedAreaFromTarget(element);
		if (terminalContextId === null) continue;
		const panel = element.closest('[data-slot="workbench-panel"]');
		return { panelId: panel?.getAttribute('data-panel-id') ?? null, terminalContextId };
	}
	return null;
}

/**
 * The layout's stops in its order, given as the layout holds them, with the File Bar where it takes
 * the keys: in its place in the layout, docked, opened over the layout from there, or behind a
 * maximized Area. One the layout does not hold stands at the side it shows on, and last without a
 * document to read.
 */
export function orderWorkbenchLayoutStops(
	root: ParentNode | null,
	stops: readonly WorkbenchLayoutStop[],
	fileBar: boolean,
): readonly WorkbenchLayoutStop[] {
	if (!fileBar) return stops.filter((stop) => stop.kind !== 'file-bar');
	if (stops.some((stop) => stop.kind === 'file-bar')) return stops;
	const fileBarStop: WorkbenchLayoutStop = { kind: 'file-bar' };
	const shown = root?.querySelector('[data-workbench-focus-region="file-bar"]') ?? null;
	const first = root?.querySelector('[data-slot="workbench-docked-area"]') ?? null;
	if (shown === null || first === null) return [...stops, fileBarStop];
	return shown.getBoundingClientRect().left < first.getBoundingClientRect().left
		? [fileBarStop, ...stops]
		: [...stops, fileBarStop];
}

/**
 * What holds focus at `target` for the terminal's taking focus by itself: a region, `elsewhere` for an
 * element no region holds, such as a column's toggle, or null when nothing has focus or only the
 * Peek's own controls do, which leave with it: the terminal beneath waits until it is uncovered.
 */
export function resolveWorkbenchFocusOwnerFromTarget(
	target: EventTarget | null,
): WorkbenchFocusRegion | 'elsewhere' | null {
	if (!(target instanceof Element) || target === target.ownerDocument.body) return null;
	if (target.closest(WEB_PEEK_SELECTOR) !== null) return null;
	return resolveWorkbenchFocusRegionFromTarget(target) ?? 'elsewhere';
}

/** With `exceptCommandSurface`, the command surface and what it holds do not count. */
export function isWorkbenchExclusiveFocusTarget(
	target: EventTarget | null,
	exceptCommandSurface = false,
): boolean {
	if (!(target instanceof Element)) return false;
	const surface = target.closest(WORKBENCH_EXCLUSIVE_FOCUS_SURFACE_SELECTOR);
	return surface !== null && !(exceptCommandSurface && isInCommandSurface(surface));
}

/**
 * Hears each focus change in `ownerDocument` outside a menu or dialog, with whether a closing menu
 * or dialog made it: one gives the keys back to what had them before it opened, which is not the
 * person going there, so what a choice of that menu did with the keys stands.
 */
export function listenForWorkbenchFocus(
	ownerDocument: Document,
	hear: (event: FocusEvent, givenBack: boolean) => void,
): () => void {
	let inSurface = isWorkbenchExclusiveFocusTarget(ownerDocument.activeElement);
	const onFocusIn = (event: FocusEvent): void => {
		const givenBack = inSurface;
		inSurface = isWorkbenchExclusiveFocusTarget(event.target);
		if (!inSurface) hear(event, givenBack);
	};
	ownerDocument.addEventListener('focusin', onFocusIn, true);
	return () => ownerDocument.removeEventListener('focusin', onFocusIn, true);
}

/** With `exceptCommandSurface`, the command surface and what it holds do not count. */
export function hasWorkbenchExclusiveFocusSurface(
	root: ParentNode,
	exceptCommandSurface = false,
): boolean {
	if (!exceptCommandSurface) {
		return root.querySelector(WORKBENCH_EXCLUSIVE_FOCUS_SURFACE_SELECTOR) !== null;
	}
	return Array.from(root.querySelectorAll(WORKBENCH_EXCLUSIVE_FOCUS_SURFACE_SELECTOR)).some(
		(surface) => !isInCommandSurface(surface),
	);
}

/** Whether `target` is in a text field inside `root`, as an inline rename field inside a tree is. */
export function isWorkbenchTextEntryWithin(target: EventTarget | null, root: Element): boolean {
	if (!(target instanceof Element)) return false;
	const entry = target.closest(TEXT_ENTRY_SELECTOR);
	return entry !== null && entry !== root && root.contains(entry);
}

/**
 * Whether `target` is in a terminal's viewport: the terminal itself or its find bar, which receive
 * every key the window leaves them.
 */
export function isWorkbenchTerminalTarget(target: EventTarget | null): boolean {
	return target instanceof Element && target.closest(TERMINAL_VIEWPORT_SELECTOR) !== null;
}

export function hasWorkbenchCommandSurface(root: ParentNode): boolean {
	return root.querySelector(WORKBENCH_COMMAND_SURFACE_SELECTOR) !== null;
}

function isInCommandSurface(element: Element): boolean {
	return element.closest(WORKBENCH_COMMAND_SURFACE_SELECTOR) !== null;
}
