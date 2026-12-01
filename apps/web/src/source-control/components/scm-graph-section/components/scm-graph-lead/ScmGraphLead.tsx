import type { ReactNode } from 'react';

import { scmGraphDrawing, scmGraphPassing } from '../../../../graph/scm-graph-drawing';
import { scmGraphColumn } from '../../../../graph/scm-graph-lanes';
import { scmGraphReach, scmGraphRings } from '../../../../graph/scm-graph-rings';
import type { ScmGraphItem } from '../../../../graph/scm-graph-tree';
import { ScmGraphLanes } from '../scm-graph-lanes/ScmGraphLanes';

interface ScmGraphLeadProps {
	/** Whether an entry's changes show below it. */
	readonly expanded: boolean;
	readonly item: ScmGraphItem;
}

/** What a row of the graph starts with: its entry's lanes, or the lanes that pass beside it. */
export function ScmGraphLead({ expanded, item }: ScmGraphLeadProps): ReactNode {
	switch (item.kind) {
		case 'graph':
			return null;
		case 'entry': {
			const { circles, paths, width } = scmGraphDrawing(item.entry.row);
			const [circle] = circles;
			return (
				<ScmGraphLanes
					circle={
						circle === undefined
							? null
							: {
									center: circle.center,
									reach: scmGraphReach(circles),
									rings: scmGraphRings(circles),
								}
					}
					faded={false}
					paths={paths}
					wide={expanded ? paths.length - 1 : null}
					width={width}
				/>
			);
		}
		case 'change':
		case 'folder': {
			const { row } = item.entry;
			const { paths, width } = scmGraphPassing(row.output);
			return (
				<ScmGraphLanes
					circle={null}
					faded={false}
					paths={paths}
					wide={scmGraphColumn(row)}
					width={width}
				/>
			);
		}
		case 'more': {
			const { paths, width } = scmGraphPassing(item.lanes);
			return <ScmGraphLanes circle={null} faded paths={paths} wide={null} width={width} />;
		}
	}
}
