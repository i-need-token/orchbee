import { PointerDragKind } from '../../pointer-drag';
import type { GraphDragged } from '../types/graph-menu';
import type { GitGraphModel } from './GitGraphModel';

interface GraphDrag {
	readonly dragged: GraphDragged;
	/** The graph it is from. */
	readonly model: GitGraphModel;
}

/** Drags of commits, branches and tags, which only the graph they are from takes. */
export const GRAPH_DRAG = new PointerDragKind<GraphDrag>();
