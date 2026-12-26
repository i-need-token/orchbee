import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchDockedOwnViews } from '../../model/WorkbenchDockedOwnViews';
import styles from './WorkbenchDockedOwnView.module.css';

interface WorkbenchDockedOwnViewProps {
	/** The docked Area of Tabs, by its terminal context. */
	readonly areaId: string;
	/** What the Area shows of its own: the Panels of its shown Tab. */
	readonly children: React.ReactNode;
	readonly docked: WorkbenchDockedOwnViews;
	/** Takes the place that the view in front is drawn into, and null once none is in front. */
	readonly onBody: (areaId: string, body: HTMLElement | null) => void;
}

/**
 * The content of a docked Area of Tabs whose row holds views of this window's own, such as a new
 * file's text. While one of them is in front it shows in the Area's place, and what the Area shows of
 * its own stays behind it at its size, so that its terminals keep theirs, out of reach of the pointer
 * and the keys.
 */
export function WorkbenchDockedOwnView({
	areaId,
	children,
	docked,
	onBody,
}: WorkbenchDockedOwnViewProps): React.ReactNode {
	const readShown = (): boolean => docked.shownIn(areaId) !== null;
	const shown = React.useSyncExternalStore(docked.subscribe, readShown, readShown);
	const takeBody = useMemoizedFn((body: HTMLDivElement | null): void => {
		onBody(areaId, body);
	});
	return (
		<>
			<div className={styles['behind']} data-behind={shown || undefined} inert={shown}>
				{children}
			</div>
			{shown ? (
				<div className={styles['body']} data-slot='workbench-docked-own-view' ref={takeBody} />
			) : null}
		</>
	);
}
