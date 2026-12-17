import type { WorkbenchFocusRegion, WorkbenchFocusResolution } from './resolveWorkbenchFocusTarget';

/** Where focus is in the region cycle where a Session lays out Areas of Tabs. */
export interface WorkbenchAreaFocusPosition {
	/** The docked Area of Tabs focus is in, its Tab row included; null outside one. */
	readonly docked: string | null;
	/** The floating window is one region, whichever of the Tabs it holds has focus. */
	readonly region: WorkbenchFocusRegion | null;
}

/** A stop of the layout: one of its docked Areas of Tabs, or the File Bar. */
export type WorkbenchLayoutStop =
	| { readonly kind: 'docked'; readonly terminalContextId: string }
	| { readonly kind: 'file-bar' };

type Stop =
	| { readonly kind: 'area'; readonly terminalContextId: string }
	| { readonly kind: 'region'; readonly region: WorkbenchFocusRegion };

/**
 * The region cycle where a Session lays out Areas of Tabs, one Area at a time in the spec's order:
 * the sidebar, then the layout's Areas in their order, the File Bar among them. A docked Area's Tab
 * row is part of that Area, and the floating window, picture in picture included, comes just before
 * the first docked Area, which it covers with the rest.
 */
export function resolveWorkbenchAreaFocusTarget({
	current,
	direction,
	exclusiveSurfaceActive,
	layout,
	overlay,
	sidebar,
}: {
	readonly current: WorkbenchAreaFocusPosition;
	readonly direction: 'next' | 'previous';
	readonly exclusiveSurfaceActive: boolean;
	/** The layout's stops that can take the keys, in the layout's order. */
	readonly layout: readonly WorkbenchLayoutStop[];
	/** Whether the floating window shows, large or as picture in picture. */
	readonly overlay: boolean;
	/** Whether the sidebar shows. */
	readonly sidebar: boolean;
}): WorkbenchFocusResolution {
	if (exclusiveSurfaceActive) return { kind: 'unavailable', reason: 'exclusive-surface-active' };
	const region = (name: WorkbenchFocusRegion): Stop => ({ kind: 'region', region: name });
	const area = (terminalContextId: string): Stop => ({ kind: 'area', terminalContextId });
	const firstDocked = layout.findIndex((stop) => stop.kind === 'docked');
	const stops: readonly Stop[] = [
		...(sidebar ? [region('sidebar')] : []),
		...layout.flatMap((stop, index) => {
			if (stop.kind === 'file-bar') return [region('file-bar')];
			return index === firstDocked && overlay
				? [region('file-overlay'), area(stop.terminalContextId)]
				: [area(stop.terminalContextId)];
		}),
		...(overlay && firstDocked < 0 ? [region('file-overlay')] : []),
	];
	const dockedAt = (terminalContextId: string | null) =>
		stops.findIndex((stop) =>
			terminalContextId === null
				? stop.kind === 'area' && layout.some((each) => each.kind === 'docked')
				: stop.kind === 'area' && stop.terminalContextId === terminalContextId,
		);
	let at: number;
	if (current.region === 'terminal' || current.region === 'tab-strip') {
		at = dockedAt(current.docked);
		if (at < 0) at = dockedAt(null);
	} else {
		at = stops.findIndex((stop) => stop.kind === 'region' && stop.region === current.region);
	}
	const offset = direction === 'next' ? 1 : -1;
	const target = at < 0 ? stops[0] : stops[(at + offset + stops.length) % stops.length];
	if (target === undefined) return { kind: 'unavailable', reason: 'no-available-region' };
	if (at >= 0 && stops.length === 1) return { kind: 'unavailable', reason: 'no-different-region' };
	return target.kind === 'area'
		? { area: target.terminalContextId, kind: 'target', region: 'terminal' }
		: { kind: 'target', region: target.region };
}
