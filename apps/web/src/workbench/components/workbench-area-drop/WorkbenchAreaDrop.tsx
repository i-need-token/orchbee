import * as React from 'react';

import type { WorkbenchFloatDrop } from '../../model/WorkbenchFloatDrop';
import type { WorkbenchAreaReference } from '../../types/workbench-authority';
import { WorkbenchDropHint } from '../workbench-drop-hint/WorkbenchDropHint';
import { useWorkbenchAreaDrop } from './hooks/useWorkbenchAreaDrop';
import styles from './WorkbenchAreaDrop.module.css';

interface WorkbenchAreaDropProps {
	readonly area: WorkbenchAreaReference;
	/** The Area's name, the title of the Tab it shows, read while a drag is over it. */
	readonly areaName: () => string;
	/** Whether the Area stands in the layout, whose edges make new Areas; a floating window's have none. */
	readonly docked: boolean;
	readonly float: WorkbenchFloatDrop;
	/** The Workspace the Area belongs to. */
	readonly workspaceId: string;
}

/**
 * Makes the Area content it stands in, which positions it, a place for a whole Tab or Area dragged
 * there, and shows the place a release would take in the accent's tint, as VS Code shows an editor
 * group's drop, with a line that says what happens: the half on a side for a new Area there, or the
 * whole Area to join it.
 */
export function WorkbenchAreaDrop({
	area,
	areaName,
	docked,
	float,
	workspaceId,
}: WorkbenchAreaDropProps): React.ReactNode {
	const [layer, setLayer] = React.useState<HTMLDivElement | null>(null);
	const zone = useWorkbenchAreaDrop(layer?.parentElement ?? null, {
		area,
		areaName,
		docked,
		float,
		workspaceId,
	});
	let shownZone: string | undefined;
	if (zone !== null) shownZone = zone.kind === 'side' ? zone.side : 'middle';
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			data-slot='workbench-area-drop'
			data-zone={shownZone}
			hidden={zone === null}
			ref={setLayer}
		>
			{zone === null ? null : <WorkbenchDropHint>{zone.hint}</WorkbenchDropHint>}
		</div>
	);
}
