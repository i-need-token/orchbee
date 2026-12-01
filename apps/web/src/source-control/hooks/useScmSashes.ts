import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import { SCM_ROW_HEIGHT } from '../constants/scm-rows';
import type { ScmSectionsState } from '../model/scm-view-state';
import type { ScmSectionsResize } from './useScmSections';

type TreeReference = React.RefObject<HTMLElement | null>;

interface UseScmSashesOptions {
	readonly changesTree: TreeReference;
	readonly graphTree: TreeReference;
	readonly repositoriesTree: TreeReference;
	readonly resize: ScmSectionsResize;
	readonly sections: ScmSectionsState;
}

/** What the sashes answer to. */
interface ScmSashes {
	readonly onDragEnd: () => void;
	readonly onDragStart: () => void;
	readonly onGraphDrag: (offset: number) => void;
	readonly onRepositoriesDrag: (offset: number) => void;
}

/** The heights of the trees as a drag began; 0 for one that does not show. */
interface ScmTreeHeights {
	readonly changes: number;
	readonly graph: number;
	readonly repositories: number;
}

const NO_HEIGHTS: ScmTreeHeights = { changes: 0, graph: 0, repositories: 0 };

function heightOf(reference: TreeReference): number {
	return reference.current?.clientHeight ?? 0;
}

/** A height that leaves one row to the tree it grows or shrinks against, and to its own. */
function fit(height: number, room: number): number {
	return Math.round(Math.max(SCM_ROW_HEIGHT, Math.min(height, room - SCM_ROW_HEIGHT)));
}

/**
 * The sashes between Source Control's sections: each resizes the sections beside it, as VS Code's do,
 * and leaves the others.
 */
export function useScmSashes({
	changesTree,
	graphTree,
	repositoriesTree,
	resize,
	sections,
}: UseScmSashesOptions): ScmSashes {
	const heights = React.useRef(NO_HEIGHTS);
	const onDragStart = useMemoizedFn(() => {
		heights.current = {
			changes: heightOf(changesTree),
			graph: heightOf(graphTree),
			repositories: heightOf(repositoriesTree),
		};
		resize.start();
	});
	const onRepositoriesDrag = useMemoizedFn((offset: number) => {
		const { changes, graph, repositories } = heights.current;
		const below = sections.changesCollapsed ? graph : changes;
		const repositoriesSize = fit(repositories + offset, repositories + below);
		// A Graph that shares the room evenly keeps the height it had.
		const shared = !sections.changesCollapsed && graph > 0;
		resize.move(shared ? { graphSize: graph, repositoriesSize } : { repositoriesSize });
	});
	const onGraphDrag = useMemoizedFn((offset: number) => {
		const { changes, graph } = heights.current;
		resize.move({ graphSize: fit(graph - offset, graph + changes) });
	});
	return { onDragEnd: resize.end, onDragStart, onGraphDrag, onRepositoriesDrag };
}
