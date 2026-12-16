import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { listDockedAreaContexts, type WorkbenchDockedArea } from '../../project-workspace';
import { foldDockedAreas } from '../model/workbench-docked-layout';

/** The docked Areas of Tabs a narrow window folds away, which it keeps nowhere. */
export interface WorkbenchAreaFolds {
	/** The Areas folded away, which show by name at the start of the first shown Area's Tab row. */
	readonly folded: ReadonlySet<string>;
	/** Takes the element whose room the docked layout fills. */
	readonly roomReference: (element: HTMLElement | null) => void;
	/** The folded Area the keys act on, which shows over the layout until they go elsewhere. */
	readonly shown: string | null;
}

interface UseWorkbenchAreaFoldsOptions {
	/** Whether the window folds Areas at all; the mobile layout and a maximized Area do not. */
	readonly enabled: boolean;
	/** The Area of Tabs the keys act on, docked or floating. */
	readonly keysArea: string | null;
	/** The shown Workspace's docked layout. */
	readonly layout: WorkbenchDockedArea;
}

const NONE: ReadonlySet<string> = new Set();

function sameAreas(first: ReadonlySet<string>, second: ReadonlySet<string>): boolean {
	return first.size === second.size && [...first].every((id) => second.has(id));
}

/**
 * Folds the docked Areas of Tabs a window has no room for. As the window narrows the Areas shrink by
 * the layout's shares, which stay as they are; once one would be smaller than its least size, the File
 * Bar steps aside, and then those farthest from the Area the keys last acted on fold, so that one never
 * does; a wider window unfolds them. Only a change of what folds renders the Workbench again.
 */
export function useWorkbenchAreaFolds({
	enabled,
	keysArea,
	layout,
}: UseWorkbenchAreaFoldsOptions): WorkbenchAreaFolds {
	const areas = listDockedAreaContexts(layout);
	const [folded, setFolded] = React.useState(NONE);
	// The docked Area the keys last acted on while it showed, which folds keep.
	const [kept, setKept] = React.useState<string | null>(null);
	const keptArea = kept !== null && areas.includes(kept) ? kept : keysArea;
	if (keysArea !== null && keysArea !== kept && areas.includes(keysArea) && !folded.has(keysArea)) {
		setKept(keysArea);
	}
	const room = React.useRef({ height: 0, width: 0 });
	const inputs = React.useRef({ enabled, keptArea, layout });
	const refold = useMemoizedFn(() => {
		const current = inputs.current;
		const next = current.enabled
			? foldDockedAreas(current.layout, room.current, current.keptArea)
			: NONE;
		setFolded((previous) => (sameAreas(previous, next) ? previous : next));
	});
	React.useLayoutEffect(() => {
		inputs.current = { enabled, keptArea, layout };
		refold();
	});
	const [element, setElement] = React.useState<HTMLElement | null>(null);
	React.useLayoutEffect(() => {
		if (element === null || typeof ResizeObserver !== 'function') return undefined;
		const measure = () => {
			const { height, width } = element.getBoundingClientRect();
			room.current = { height, width };
			refold();
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [element, refold]);
	return {
		folded,
		roomReference: setElement,
		shown: keysArea !== null && folded.has(keysArea) ? keysArea : null,
	};
}
