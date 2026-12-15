import * as React from 'react';
import { createPortal } from 'react-dom';

import { useWorkbenchDropLabelPlace } from '../../hooks/useWorkbenchDropLabelPlace';
import styles from './WorkbenchDropHint.module.css';

interface WorkbenchDropHintProps {
	/** What a release on the drop place does. */
	readonly children: React.ReactNode;
}

/**
 * The line that says what a release on a drop place does. The place lays it out, at its middle or
 * at one end, but it is drawn at that spot above everything in the window, so that a floating
 * window or a faded picture in picture over the place never hides it while the drag runs; the
 * drag's own label beside the pointer stays above it. The place selects it in its layout as
 * `[data-slot='workbench-drop-hint']`.
 */
export function WorkbenchDropHint({ children }: WorkbenchDropHintProps): React.ReactNode {
	const [standIn, setStandIn] = React.useState<HTMLSpanElement | null>(null);
	const place = useWorkbenchDropLabelPlace(standIn);
	return (
		<>
			<span className={styles['standIn']} data-slot='workbench-drop-hint' ref={setStandIn}>
				{children}
			</span>
			{standIn === null || place === null
				? null
				: createPortal(
						<span
							aria-hidden='true'
							className={styles['hint']}
							style={{
								'--ob-comp-workbench-drop-label-block-start': `${place.top}px`,
								'--ob-comp-workbench-drop-label-inline-start': `${place.left}px`,
							}}
						>
							{children}
						</span>,
						standIn.ownerDocument.body,
					)}
		</>
	);
}
