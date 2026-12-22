import * as React from 'react';

import { WorkbenchDropBox } from '../workbench-drop-box/WorkbenchDropBox';
import {
	useWorkbenchAreaDrop,
	type UseWorkbenchAreaDropOptions,
} from './hooks/useWorkbenchAreaDrop';
import styles from './WorkbenchAreaDrop.module.css';

/**
 * Makes the Area it stands in, which positions it, a place for a whole Tab or Area dragged there, and
 * shows what a release would do: the half on a side with the new Area as it will stand there, or a
 * wash over the whole of what the Area shows for what joins its Tabs, a Panel's drag included, while
 * its Tab row shows the Tab.
 */
export function WorkbenchAreaDrop(options: UseWorkbenchAreaDropOptions): React.ReactNode {
	const { area, docked, rowDrag } = options;
	const [layer, setLayer] = React.useState<HTMLDivElement | null>(null);
	const place = useWorkbenchAreaDrop(layer?.parentElement ?? null, options);
	const readJoins = () =>
		area.kind === 'tabs' && rowDrag.landing(area.terminalContextId)?.overContent === true;
	const joins = React.useSyncExternalStore(rowDrag.subscribe, readJoins, readJoins);
	return (
		<div
			aria-hidden='true'
			className={styles['root']}
			data-below-row={docked || undefined}
			data-joins={joins || undefined}
			data-slot='workbench-area-drop'
			ref={setLayer}
		>
			{place === null ? null : (
				<div className={styles['half']} data-side={place.side}>
					<WorkbenchDropBox ghost={place.ghost} head='tab-row' />
				</div>
			)}
		</div>
	);
}
