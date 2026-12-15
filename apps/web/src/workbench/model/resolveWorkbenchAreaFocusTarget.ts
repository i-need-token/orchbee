import type { WorkbenchFocusRegion, WorkbenchFocusResolution } from './resolveWorkbenchFocusTarget';

/** Where focus is in the region cycle where a Session lays out Areas of Tabs. */
export interface WorkbenchAreaFocusPosition {
	/** The floating window focus is in, picture in picture included; null outside one. */
	readonly floating: string | null;
	readonly region: WorkbenchFocusRegion | null;
}

type Stop =
	| { readonly kind: 'floating'; readonly terminalContextId: string }
	| { readonly kind: 'region'; readonly region: WorkbenchFocusRegion };

/**
 * The region cycle where a Session lays out Areas of Tabs, one Area at a time in the spec's order:
 * the sidebar, the layout's regions from left to right, then each floating window, picture in
 * picture included. The docked Area's Tab row is part of that Area, and the file overlay comes just
 * before the docked Area it covers.
 */
export function resolveWorkbenchAreaFocusTarget({
	current,
	direction,
	exclusiveSurfaceActive,
	floating,
	layout,
	overlay,
	sidebar,
}: {
	readonly current: WorkbenchAreaFocusPosition;
	readonly direction: 'next' | 'previous';
	readonly exclusiveSurfaceActive: boolean;
	/** The shown Workspace's floating windows, in the order they opened. */
	readonly floating: readonly string[];
	/** The layout's regions that can take the keys, from left to right. */
	readonly layout: readonly Extract<WorkbenchFocusRegion, 'file-bar' | 'terminal'>[];
	/** Whether the file overlay shows. */
	readonly overlay: boolean;
	/** Whether the sidebar shows. */
	readonly sidebar: boolean;
}): WorkbenchFocusResolution {
	if (exclusiveSurfaceActive) return { kind: 'unavailable', reason: 'exclusive-surface-active' };
	const region = (name: WorkbenchFocusRegion): Stop => ({ kind: 'region', region: name });
	const stops: readonly Stop[] = [
		...(sidebar ? [region('sidebar')] : []),
		...layout.flatMap((name) =>
			name === 'terminal' && overlay ? [region('file-overlay'), region(name)] : [region(name)],
		),
		...(overlay && !layout.includes('terminal') ? [region('file-overlay')] : []),
		...floating.map((terminalContextId): Stop => ({ kind: 'floating', terminalContextId })),
	];
	const at = stops.findIndex((stop) =>
		current.floating === null
			? stop.kind === 'region' &&
				stop.region === (current.region === 'tab-strip' ? 'terminal' : current.region)
			: stop.kind === 'floating' && stop.terminalContextId === current.floating,
	);
	const offset = direction === 'next' ? 1 : -1;
	const target = at < 0 ? stops[0] : stops[(at + offset + stops.length) % stops.length];
	if (target === undefined) return { kind: 'unavailable', reason: 'no-available-region' };
	if (at >= 0 && stops.length === 1) return { kind: 'unavailable', reason: 'no-different-region' };
	return target.kind === 'floating'
		? { floating: target.terminalContextId, kind: 'target', region: 'terminal' }
		: { kind: 'target', region: target.region };
}
