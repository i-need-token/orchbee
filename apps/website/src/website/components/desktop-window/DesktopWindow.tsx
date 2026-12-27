import type { ReactElement, ReactNode } from 'react';

import { stillOf, trackOf } from '../figure/figure-attributes';
import type { Changing } from '../figure/tellStory';
import { WindowControls } from '../window-controls/WindowControls';
import { DesktopRail, type DesktopRailProject } from '../desktop-rail/DesktopRail';
import { SHOP_PROJECTS } from '../desktop-rail/shop-projects';
import styles from './DesktopWindow.module.css';

/**
 * The sizes a drawn desktop application comes in: `full`, 1180 by 640 pixels zoomed to the width of
 * its nearest container; `wide`, 1280 by 640 pixels, room for three terminals side by side, which
 * on a tablet and a phone keeps its text readable and is cut off instead; `band`,
 * 1180 pixels wide at the height its holder gives it, for a picture that shows the window down to its
 * bottom edge; `fit`, as large as its holder, at the product's own size.
 */
type DesktopWindowSize = 'full' | 'wide' | 'band' | 'fit';

/** A color theme of the product: whether it is light or dark, and its `name` unless it is the one the
 * product starts with. */
export interface DesktopWindowTheme {
	readonly polarity: 'light' | 'dark';
	readonly name?: string;
}

/** The column a `wide` window's holder starts with where it is too narrow for all of it: the Sidebar, the
 * main area or the main area's second half. */
export type DesktopWindowColumn = 'sidebar' | 'main' | 'half';

/**
 * The Orchbee desktop application in its window, as it shows on a Mac to every visitor: one ground,
 * on which lie the narrow bar of Projects (`projects`) under the traffic lights, the Sidebar's list
 * (`sidebar`) with every Project or the one `chosen`, the main area (`children`: an Area, or several side
 * by side), the File Bar where it is docked (`fileBar`), and on top the `pointer` of the figure it belongs
 * to. Its colors are the product's own system colors in the color theme its root scopes (`theme`). Where a
 * `wide` window does not fit its holder, it moves over to one of its columns (`column`), such as the one
 * its story has come to. It is a picture, labelled by `label`.
 */
export function DesktopWindow({
	label,
	size,
	theme = { polarity: 'light' },
	column,
	projects = SHOP_PROJECTS,
	chosen,
	sidebar,
	fileBar,
	pointer,
	children,
}: {
	label: string;
	size: DesktopWindowSize;
	theme?: DesktopWindowTheme;
	column?: Changing<DesktopWindowColumn>;
	projects?: readonly DesktopRailProject[];
	chosen?: string;
	sidebar?: ReactNode;
	fileBar?: ReactNode;
	pointer?: ReactNode;
	children: ReactNode;
}): ReactElement {
	return (
		<div
			className={styles['window']}
			data-drawn-window=''
			data-size={size}
			data-pan={column === undefined ? undefined : stillOf(column)}
			data-pans={trackOf(column)}
			data-file-bar={fileBar === undefined ? undefined : ''}
			data-theme={theme.polarity}
			data-color-theme={theme.name}
			role='img'
			aria-label={label}
		>
			<DesktopRail projects={projects} chosen={chosen} beside={sidebar !== undefined} />
			{sidebar === undefined ? null : <div className={styles['sidebar']}>{sidebar}</div>}
			<div className={styles['main']}>{children}</div>
			{fileBar === undefined ? null : <div className={styles['fileBar']}>{fileBar}</div>}
			<WindowControls />
			{pointer}
		</div>
	);
}
