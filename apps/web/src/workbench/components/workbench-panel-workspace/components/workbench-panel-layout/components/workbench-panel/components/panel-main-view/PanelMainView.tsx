import * as React from 'react';

import { copyViewInto } from './utils/copyViewInto';
import styles from './PanelMainView.module.css';

interface PanelMainViewProps {
	readonly children: React.ReactNode;
	/**
	 * How the view leaves where another one takes its place, over which it lies until that one shows
	 * something: as its `picture`, for which the view itself ends at once, or as the `view`, for one
	 * that nothing else can draw. Absent while it stands.
	 */
	readonly leaves?: 'picture' | 'view' | undefined;
}

/**
 * What stands in the place of a Panel's main terminal: that, its Agent's conversation or the page a
 * new one starts on. One that leaves takes no key and no press, and its picture stays as it was,
 * whatever becomes of what the view showed.
 */
export function PanelMainView({ children, leaves }: PanelMainViewProps): React.ReactNode {
	const root = React.useRef<HTMLDivElement>(null);
	const picture = React.useRef<HTMLDivElement>(null);
	const [ended, setEnded] = React.useState(false);
	const leavesPicture = leaves === 'picture';
	// The view still stands as this runs, and has ended before the window draws again.
	React.useLayoutEffect(() => {
		const view = root.current?.firstElementChild ?? null;
		const place = picture.current;
		if (!leavesPicture || view === null || place === null) return undefined;
		copyViewInto(place, view);
		setEnded(true);
		return () => setEnded(false);
	}, [leavesPicture]);
	return (
		<div className={styles['root']} data-leaves={leaves} inert={leaves !== undefined} ref={root}>
			{leavesPicture && ended ? null : children}
			{leavesPicture ? <div aria-hidden className={styles['picture']} ref={picture} /> : null}
		</div>
	);
}
