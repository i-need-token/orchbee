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

/** The floating window, or its picture in picture, that holds `target`, by its Area of Tabs. */
export function resolveWorkbenchFloatingAreaFromTarget(target: EventTarget | null): string | null {
	if (!(target instanceof Element)) return null;
	return (
		target
			.closest('[data-slot="workbench-floating-window"], [data-slot="workbench-floating-pip"]')
			?.getAttribute('data-terminal-context-id') ?? null
	);
}

/**
 * The layout's regions in the order they stand, from left to right and then from top to bottom;
 * regions that are not drawn, or stand at the same place, keep the order given.
 */
export function orderWorkbenchLayoutRegions<Region extends WorkbenchFocusRegion>(
	root: ParentNode,
	regions: readonly Region[],
): readonly Region[] {
	const place = (region: Region) =>
		root.querySelector(`[data-workbench-focus-region="${region}"]`)?.getBoundingClientRect() ??
		null;
	const places = new Map(regions.map((region) => [region, place(region)]));
	return [...regions].sort((first, second) => {
		const a = places.get(first);
		const b = places.get(second);
		if (a === null || a === undefined || b === null || b === undefined) return 0;
		return a.left - b.left || a.top - b.top;
	});
}

/**
 * What holds focus at `target` for the terminal's taking focus by itself: a region, `elsewhere` for an
 * element no region holds, such as a column's toggle, or null when nothing has focus.
 */
export function resolveWorkbenchFocusOwnerFromTarget(
	target: EventTarget | null,
): WorkbenchFocusRegion | 'elsewhere' | null {
	if (!(target instanceof Element) || target === target.ownerDocument.body) return null;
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
