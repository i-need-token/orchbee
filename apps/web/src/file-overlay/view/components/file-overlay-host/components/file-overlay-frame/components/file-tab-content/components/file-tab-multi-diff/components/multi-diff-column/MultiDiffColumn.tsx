import { useMemoizedFn } from '@orchbee/foundation/react';
import { useRef, useState, type ReactNode } from 'react';

import { ColumnSash } from '../../../../../../../../../../../../column-sash';
import { DEFAULT_FILE_OVERLAY_DIFF_VIEW } from '../../../../../../../../../../../model';
import {
	useFileOverlayHostChangeDiffView,
	useFileOverlayHostDiffView,
	useFileOverlayHostStore,
} from '../../../../../../../../contexts/file-overlay-host-store';
import styles from './MultiDiffColumn.module.css';

/** VS Code's least widths of the file list and of the diffs beside it. */
const LEAST_WIDTH = 160;
const LEAST_DIFFS_WIDTH = 400;

interface MultiDiffColumnProps {
	readonly children: ReactNode;
}

/**
 * The column beside a multi-diff's diffs that its file list fills, on the side of them VS Code's
 * position says. Dragging its edge resizes it, and a double-click there gives it VS Code's width
 * back; where the tab is too narrow, the diffs keep theirs first. Picture-in-picture, which only
 * shows the content, leaves all of itself to the diffs.
 */
export function MultiDiffColumn({ children }: MultiDiffColumnProps): ReactNode {
	const { fileList } = useFileOverlayHostDiffView();
	const changeDiffView = useFileOverlayHostChangeDiffView();
	const pip = useFileOverlayHostStore((state) => state.mode.kind === 'pip');
	const columnReference = useRef<HTMLDivElement>(null);
	const startWidth = useRef(0);
	const [dragged, setDragged] = useState<number | null>(null);
	const change = useMemoizedFn((width: number) => {
		setDragged(null);
		changeDiffView({ fileList: { ...fileList, width } });
	});
	const drag = useMemoizedFn((offset: number) => {
		const whole = columnReference.current?.parentElement?.clientWidth ?? 0;
		const width = startWidth.current + (fileList.position === 'left' ? offset : -offset);
		const most = Math.max(LEAST_WIDTH, whole - LEAST_DIFFS_WIDTH);
		setDragged(Math.round(Math.min(Math.max(width, LEAST_WIDTH), most)));
	});
	const width = dragged ?? fileList.width;
	return (
		<>
			{pip ? null : (
				<ColumnSash
					onDrag={drag}
					onDragEnd={() => {
						if (dragged !== null) change(dragged);
					}}
					onDragStart={() => {
						startWidth.current = columnReference.current?.offsetWidth ?? fileList.width;
					}}
					onReset={() => change(DEFAULT_FILE_OVERLAY_DIFF_VIEW.fileList.width)}
				/>
			)}
			<div
				className={styles['root']}
				data-position={fileList.position}
				hidden={pip}
				ref={columnReference}
				style={{
					'--ob-comp-file-overlay-file-list-width': `clamp(${LEAST_WIDTH}px, ${width}px, max(${LEAST_WIDTH}px, 100% - ${LEAST_DIFFS_WIDTH}px))`,
				}}
			>
				{children}
			</div>
		</>
	);
}
