import { useMemoizedFn } from '@orchbee/foundation/react';

import type { PointerDrag, PointerDragPoint } from '../../pointer-drag';
import { GRAPH_DRAG } from '../model/graph-drag';
import type { GitGraphModel } from '../model/GitGraphModel';
import type {
	GraphDragged,
	GraphDropPlace,
	GraphMenuGroup,
	GraphMenuTarget,
} from '../types/graph-menu';
import type { GraphMenu } from './useGraphMenu';

/** What a list of the graph does with what is dragged onto its commits, branches and tags. */
interface GraphDrops {
	/** Offers what can be done there, in a menu at the pointer; `on` names the row for its look. */
	readonly drop: (
		drag: PointerDrag,
		onto: GraphDropPlace,
		point: Pick<PointerDragPoint, 'clientX' | 'clientY'>,
		on?: string,
	) => void;
	/** Whether there is anything to do with a drag there. */
	readonly offers: (drag: PointerDrag, onto: GraphDropPlace) => boolean;
	readonly takes: (drag: PointerDrag) => boolean;
}

/** Whether a drag is over the very thing it carries. */
function isItself(dragged: GraphDragged, onto: GraphDropPlace): boolean {
	return dragged.kind === 'reference'
		? onto.kind === 'reference' && onto.name === dragged.name
		: onto.kind === 'commit' && dragged.commits.includes(onto.commit);
}

/** Takes the drags of one graph. A drop does nothing by itself: it asks what is wanted, in a menu. */
export function useGraphDrops(
	model: GitGraphModel,
	menu: Pick<GraphMenu, 'showAt'>,
	menuOf: (target: GraphMenuTarget) => readonly GraphMenuGroup[],
): GraphDrops {
	const menuFor = (drag: PointerDrag, onto: GraphDropPlace): readonly GraphMenuGroup[] => {
		const carried = GRAPH_DRAG.read(drag);
		return carried === undefined || isItself(carried.dragged, onto)
			? []
			: menuOf({ dragged: carried.dragged, kind: 'drop', onto });
	};
	return {
		drop: useMemoizedFn((drag, onto, point, on) => {
			menu.showAt(menuFor(drag, onto), point, on);
		}),
		offers: useMemoizedFn((drag, onto) => menuFor(drag, onto).length > 0),
		takes: useMemoizedFn((drag) => GRAPH_DRAG.read(drag)?.model === model),
	};
}
