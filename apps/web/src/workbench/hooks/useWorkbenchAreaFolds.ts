import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { listDockedAreaContexts, type WorkbenchDockedArea } from '../../project-workspace';
import {
	arrangeDockedAreas,
	type WorkbenchDockedArrangement,
} from '../model/workbench-docked-layout';

/** What a narrow window leaves out of the docked layout, which it keeps nowhere. */
export interface WorkbenchAreaFolds {
	/** Whether the File Bar has the room to dock beside the Areas shown; else it steps aside. */
	readonly fileBarDocks: boolean;
	/** The Areas folded away, which show by name at the start of the first shown Area's Tab row. */
	readonly folded: ReadonlySet<string>;
	/** Takes the element whose room the docked layout fills. */
	readonly roomReference: (element: HTMLElement | null) => void;
	/** The folded Area the keys act on, which shows over the layout until they go elsewhere. */
	readonly shown: string | null;
}

interface UseWorkbenchAreaFoldsOptions {
	/**
	 * Whether the window folds Areas at all; the mobile layout and a maximized Area do not. Whether the
	 * File Bar docks is the layout's answer without one, so it is there as soon as that Area restores.
	 */
	readonly enabled: boolean;
	/** The Area of Tabs the keys act on, docked or floating. */
	readonly keysArea: string | null;
	/** The shown Workspace's docked layout. */
	readonly layout: WorkbenchDockedArea;
}

const NONE: ReadonlySet<string> = new Set();
/** Until the room is measured, the window shows the whole layout. */
const WHOLE_LAYOUT: WorkbenchDockedArrangement = { fileBarDocks: true, folded: NONE };

function sameArrangement(
	first: WorkbenchDockedArrangement,
	second: WorkbenchDockedArrangement,
): boolean {
	return (
		first.fileBarDocks === second.fileBarDocks &&
		first.folded.size === second.folded.size &&
		[...first.folded].every((id) => second.folded.has(id))
	);
}

/**
 * Leaves out what a window has no room for of the docked layout: the File Bar steps aside, and the
 * Areas of Tabs farthest from the Area the keys last acted on fold, so that one never does. One
 * measure of the layout's whole room decides both, which neither changes. Only a change of what it
 * leaves out renders the Workbench again.
 */
export function useWorkbenchAreaFolds({
	enabled,
	keysArea,
	layout,
}: UseWorkbenchAreaFoldsOptions): WorkbenchAreaFolds {
	const areas = listDockedAreaContexts(layout);
	const [arrangement, setArrangement] = React.useState(WHOLE_LAYOUT);
	const folded = enabled ? arrangement.folded : NONE;
	// The docked Area the keys last acted on while it showed, which folds keep.
	const [kept, setKept] = React.useState<string | null>(null);
	const keptArea = kept !== null && areas.includes(kept) ? kept : keysArea;
	if (keysArea !== null && keysArea !== kept && areas.includes(keysArea) && !folded.has(keysArea)) {
		setKept(keysArea);
	}
	const room = React.useRef({ height: 0, width: 0 });
	const inputs = React.useRef({ keptArea, layout });
	const arrange = useMemoizedFn(() => {
		const current = inputs.current;
		const next = arrangeDockedAreas(current.layout, room.current, current.keptArea);
		setArrangement((previous) => (sameArrangement(previous, next) ? previous : next));
	});
	React.useLayoutEffect(() => {
		inputs.current = { keptArea, layout };
		arrange();
	});
	const [element, setElement] = React.useState<HTMLElement | null>(null);
	React.useLayoutEffect(() => {
		if (element === null || typeof ResizeObserver !== 'function') return undefined;
		const measure = () => {
			const { height, width } = element.getBoundingClientRect();
			room.current = { height, width };
			arrange();
		};
		measure();
		const observer = new ResizeObserver(measure);
		observer.observe(element);
		return () => observer.disconnect();
	}, [arrange, element]);
	return {
		fileBarDocks: arrangement.fileBarDocks,
		folded,
		roomReference: setElement,
		shown: keysArea !== null && folded.has(keysArea) ? keysArea : null,
	};
}
