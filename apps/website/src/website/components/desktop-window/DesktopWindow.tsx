import type { ReactElement, ReactNode } from 'react';

import { trackOf } from '../figure/figure-attributes';
import type { Track } from '../figure/tellStory';
import { WindowControls } from '../window-controls/WindowControls';
import styles from './DesktopWindow.module.css';

/**
 * The sizes a drawn desktop application comes in: `full`, 1180 by 640 pixels zoomed to the width of
 * its nearest container; `wide`, 1280 by 640 pixels, room for three terminals side by side, which
 * on a tablet and a phone keeps its text readable and is cut off instead; `band`,
 * 1180 pixels wide at the height its holder gives it, for a picture that shows the window down to its
 * bottom edge; `fit`, as large as its holder, at the product's own size.
 */
type DesktopWindowSize = 'full' | 'wide' | 'band' | 'fit';

/** The column a `wide` window's holder starts with where it is too narrow for all of it: the Sidebar, the
 * main area or the main area's second half. */
export type DesktopWindowColumn = 'sidebar' | 'main' | 'half';

/**
 * The Orchbee desktop application in its window, as it shows on a Mac to every visitor: the
 * traffic lights over the start of its sidebar, or of its Tab strip while the sidebar is hidden, then
 * the main area (`children`: a Tab strip and the Panels), the File Bar where it is docked (`fileBar`),
 * what lies over all of it while it is open, such as a menu or a dialog (`over`), and on top the
 * `pointer` of the figure it belongs to. Its colors are the product's own
 * system colors in the light look its root scopes. Where a `wide` window does not fit its holder, it
 * moves over to the column its story has come to (`column`). `closePlace` names its close button for a
 * pointer.
 * It is a picture, labelled by `label`.
 */
export function DesktopWindow({
	label,
	size,
	column,
	sidebar,
	fileBar,
	over,
	pointer,
	closePlace,
	children,
}: {
	label: string;
	size: DesktopWindowSize;
	column?: Track<DesktopWindowColumn>;
	sidebar?: ReactNode;
	fileBar?: ReactNode;
	over?: ReactNode;
	pointer?: ReactNode;
	closePlace?: string;
	children: ReactNode;
}): ReactElement {
	return (
		<div
			className={styles['window']}
			data-drawn-window=''
			data-size={size}
			data-pan={column?.still}
			data-pans={trackOf(column)}
			data-sidebar={sidebar === undefined ? undefined : ''}
			data-file-bar={fileBar === undefined ? undefined : ''}
			data-theme='light'
			role='img'
			aria-label={label}
		>
			{sidebar === undefined ? null : <div className={styles['sidebar']}>{sidebar}</div>}
			<div className={styles['main']}>{children}</div>
			{fileBar === undefined ? null : <div className={styles['fileBar']}>{fileBar}</div>}
			<WindowControls closePlace={closePlace} />
			{over}
			{pointer}
		</div>
	);
}
