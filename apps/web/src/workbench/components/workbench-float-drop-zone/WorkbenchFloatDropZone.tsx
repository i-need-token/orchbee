import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';
import { createPortal } from 'react-dom';

import { registerPointerDropTarget } from '../../../pointer-drag';
import { useWorkbenchDropLabelPlace } from '../../hooks/useWorkbenchDropLabelPlace';
import { WORKBENCH_CONTENT_DRAG, WORKBENCH_PANEL_DRAG } from '../../model/workbench-content-drag';
import type { WorkbenchFloatDrop } from '../../model/WorkbenchFloatDrop';
import styles from './WorkbenchFloatDropZone.module.css';

interface WorkbenchFloatDropZoneProps {
	readonly float: WorkbenchFloatDrop;
}

/**
 * The place at the top right of the terminal area where a drag of a content or a Panel drops to
 * become a new floating window, shown while such a drag runs, as VS Code shows a target for a new
 * window. It lights up while a release would float what the drag carries, over it or with Alt held
 * anywhere. Laid out there, it is drawn at that spot above everything in the window, so that a
 * picture in picture standing there never hides it. A drag drops here through this target, except
 * that a Panel's drag finds the place by its slot while its own Tab's layout carries it. What is
 * already alone in a floating window of one Tab stays.
 */
export function WorkbenchFloatDropZone({ float }: WorkbenchFloatDropZoneProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const state = React.useSyncExternalStore(float.subscribe, float.getSnapshot, float.getSnapshot);
	const [standIn, setStandIn] = React.useState<HTMLDivElement | null>(null);
	const [element, setElement] = React.useState<HTMLDivElement | null>(null);
	const place = useWorkbenchDropLabelPlace(standIn);
	React.useEffect(() => {
		if (element === null) return undefined;
		return registerPointerDropTarget(element, {
			drop: (drag) => {
				float.light(false);
				const payload = WORKBENCH_CONTENT_DRAG.read(drag) ?? WORKBENCH_PANEL_DRAG.read(drag);
				if (payload !== undefined && !payload.aloneInWindow) payload.move({ kind: 'float' });
			},
			leave: () => {
				float.light(false);
			},
			over: (drag) => {
				const payload = WORKBENCH_CONTENT_DRAG.read(drag) ?? WORKBENCH_PANEL_DRAG.read(drag);
				const lands = payload !== undefined && !payload.aloneInWindow;
				float.light(lands);
				return lands;
			},
			takes: (drag) =>
				WORKBENCH_CONTENT_DRAG.read(drag) !== undefined ||
				WORKBENCH_PANEL_DRAG.read(drag) !== undefined,
		});
	}, [element, float]);
	if (!state.shown) return null;
	const content = (
		<>
			<ProductIcon name='open-in-window' />
			<span>{intl.formatMessage(workbenchMessages.floatingWindowDrop)}</span>
		</>
	);
	return (
		<>
			<div aria-hidden='true' className={styles['standIn']} ref={setStandIn}>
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
