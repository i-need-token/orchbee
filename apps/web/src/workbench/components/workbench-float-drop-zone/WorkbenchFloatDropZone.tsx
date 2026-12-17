import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';
import { createPortal } from 'react-dom';

import { useFloatingFramePipBox, type FloatingFramePipPlace } from '../../../floating-frame';
import { registerPointerDropTarget, type PointerDrag } from '../../../pointer-drag';
import { useWorkbenchDropLabelPlace } from '../../hooks/useWorkbenchDropLabelPlace';
import { WORKBENCH_TAB_DRAG } from '../../model/workbench-area-drag';
import { WORKBENCH_PANEL_DRAG } from '../../model/workbench-content-drag';
import type { WorkbenchFloatDrop } from '../../model/WorkbenchFloatDrop';
import styles from './WorkbenchFloatDropZone.module.css';

interface WorkbenchFloatDropZoneProps {
	readonly float: WorkbenchFloatDrop;
	/** Where the floating window stands small in this window. */
	readonly pipPlace: FloatingFramePipPlace;
}

/** What `drag` carries that the floating window can take; undefined for anything else. */
function carriedBy(drag: PointerDrag) {
	return WORKBENCH_PANEL_DRAG.read(drag) ?? WORKBENCH_TAB_DRAG.read(drag);
}

/**
 * The place where a drag of a Panel or a whole Tab drops into the Workspace's floating window, shown
 * while such a drag runs in the middle of the box where that window stands small, or would. It lights
 * up while a release would move what the drag carries there, over it or with Alt held anywhere. Laid
 * out there, it is drawn at that spot above everything in the window, so that the small window never
 * hides it. No larger than its words, it leaves the rest of that box to the places beneath. A drag
 * drops here through this target, except that a Panel's drag finds the place by its slot while its
 * own Tab's layout carries it.
 */
export function WorkbenchFloatDropZone({
	float,
	pipPlace,
}: WorkbenchFloatDropZoneProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const state = React.useSyncExternalStore(float.subscribe, float.getSnapshot, float.getSnapshot);
	const box = useFloatingFramePipBox(pipPlace, state.shown);
	const [standIn, setStandIn] = React.useState<HTMLDivElement | null>(null);
	const [element, setElement] = React.useState<HTMLDivElement | null>(null);
	const place = useWorkbenchDropLabelPlace(standIn);
	React.useEffect(() => {
		if (element === null) return undefined;
		return registerPointerDropTarget(element, {
			drop: (drag) => {
				float.light(false);
				const carried = carriedBy(drag);
				if (carried?.inFloatingWindow === false) carried.move({ kind: 'float' });
			},
			leave: () => {
				float.light(false);
			},
			over: (drag) => {
				const lands = carriedBy(drag)?.inFloatingWindow === false;
				float.light(lands);
				return lands;
			},
			takes: (drag) => carriedBy(drag) !== undefined,
		});
	}, [element, float]);
	if (!state.shown || box === null) return null;
	const content = (
		<>
			<ProductIcon name='open-in-window' />
			<span>{intl.formatMessage(workbenchMessages.floatingWindowDrop)}</span>
		</>
	);
	return (
		<>
			<div
				aria-hidden='true'
				className={styles['standIn']}
				ref={setStandIn}
				style={{
					'--ob-comp-workbench-drop-label-block-start': `${box.top + box.height / 2}px`,
					'--ob-comp-workbench-drop-label-inline-start': `${box.left + box.width / 2}px`,
				}}
			>
				{content}
			</div>
			{standIn === null || place === null
				? null
				: createPortal(
						<div
							aria-hidden='true'
							className={styles['root']}
							data-lit={state.lit || undefined}
							data-slot='workbench-float-drop'
							ref={setElement}
							style={{
								'--ob-comp-workbench-drop-label-block-start': `${place.top}px`,
								'--ob-comp-workbench-drop-label-inline-start': `${place.left}px`,
							}}
						>
							{content}
						</div>,
						standIn.ownerDocument.body,
					)}
		</>
	);
}
