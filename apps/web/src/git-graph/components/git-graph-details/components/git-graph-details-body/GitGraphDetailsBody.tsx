import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import type { GitGraphModel } from '../../../../model/GitGraphModel';
import type { GraphDetailsView } from '../../../../model/GraphDetailsView';
import {
	LEAST_FILES_HEIGHT,
	LEAST_FILES_WIDTH,
	LEAST_MESSAGE_HEIGHT,
	LEAST_MESSAGE_WIDTH,
	USUAL_MESSAGE_SHARE,
	USUAL_MESSAGE_WIDTH,
	type GraphArrangement,
	type GraphPanes,
} from '../../../../model/graph-panes';
import { GitGraphSplit } from '../../../git-graph-split/GitGraphSplit';
import styles from './GitGraphDetailsBody.module.css';
import { useNeededHeight } from './hooks/useNeededHeight';

interface GitGraphDetailsBodyProps {
	/** What is said of it. */
	readonly facts: ReactNode;
	/** The files it changed; null where there is nothing to list files of. */
	readonly files: ReactNode;
	readonly model: GitGraphModel;
	readonly panes: GraphPanes;
	readonly place: GraphArrangement['messagePlace'];
	/** Whether all that is said of it was read. */
	readonly settled: boolean;
	/** How the details of this very thing were left. */
	readonly view: GraphDetailsView;
	/** Whether a message is among it, which a person may want more or less of. */
	readonly worded: boolean;
}

/**
 * What is said of something, and the files it changed. The files are what a person looks for, so what
 * is said gets the room it needs up to a share of it, and scrolls there, until a drag divides the two
 * otherwise. That stays for whatever the details are about next.
 */
export function GitGraphDetailsBody({
	facts,
	files,
	model,
	panes,
	place,
	settled,
	view,
	worded,
}: GitGraphDetailsBodyProps): ReactNode {
	const scroller = useRef<HTMLDivElement>(null);
	const [content, setContent] = useState<HTMLDivElement | null>(null);
	const needed = useNeededHeight(content, settled);
	useLayoutEffect(() => {
		// What shows again goes on where it was left, once there is all of it to scroll through.
		if (scroller.current !== null) scroller.current.scrollTop = settled ? view.scrolled : 0;
	}, [settled, view]);
	const said = (
		<div
			className={styles['facts']}
			data-place={place}
			ref={scroller}
			onScroll={({ currentTarget }) => {
				if (settled) view.scrolled = currentTarget.scrollTop;
			}}
		>
			<div className={styles['content']} ref={setContent}>
				{facts}
			</div>
		</div>
	);
	if (files === null) return said;
	const above = place === 'above';
	// Above the files, what has no message takes the room it needs, however much a message was given.
	const fixed = above && !worded;
	const kept = above ? panes.messageHeight : panes.messageWidth;
	const dragged = fixed ? null : kept;
	return (
		<GitGraphSplit
			after={null}
			before={{
				content: said,
				fixed,
				id: 'message',
				inset: true,
				least: above ? LEAST_MESSAGE_HEIGHT : LEAST_MESSAGE_WIDTH,
				most: dragged === null ? USUAL_MESSAGE_SHARE : undefined,
				onReset: () => model.setPanes(above ? { messageHeight: null } : { messageWidth: null }),
				onSized: (size) => model.setPanes(above ? { messageHeight: size } : { messageWidth: size }),
				size: dragged ?? (above ? needed : USUAL_MESSAGE_WIDTH),
			}}
			id='files'
			least={above ? LEAST_FILES_HEIGHT : LEAST_FILES_WIDTH}
			orientation={above ? 'vertical' : 'horizontal'}
		>
			<div className={styles['files']} data-place={place}>
				{files}
			</div>
		</GitGraphSplit>
	);
}
