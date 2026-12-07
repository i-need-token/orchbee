import add from '@vscode/codicons/src/icons/add.svg?raw';
import bell from '@vscode/codicons/src/icons/bell.svg?raw';
import check from '@vscode/codicons/src/icons/check.svg?raw';
import chevronDown from '@vscode/codicons/src/icons/chevron-down.svg?raw';
import chevronRight from '@vscode/codicons/src/icons/chevron-right.svg?raw';
import close from '@vscode/codicons/src/icons/close.svg?raw';
import ellipsis from '@vscode/codicons/src/icons/ellipsis.svg?raw';
import file from '@vscode/codicons/src/icons/file.svg?raw';
import files from '@vscode/codicons/src/icons/files.svg?raw';
import folderOpened from '@vscode/codicons/src/icons/folder-opened.svg?raw';
import folder from '@vscode/codicons/src/icons/folder.svg?raw';
import layoutSidebarLeft from '@vscode/codicons/src/icons/layout-sidebar-left.svg?raw';
import layoutSidebarRightOff from '@vscode/codicons/src/icons/layout-sidebar-right-off.svg?raw';
import layoutSidebarRight from '@vscode/codicons/src/icons/layout-sidebar-right.svg?raw';
import pulse from '@vscode/codicons/src/icons/pulse.svg?raw';
import search from '@vscode/codicons/src/icons/search.svg?raw';
import settingsGear from '@vscode/codicons/src/icons/settings-gear.svg?raw';
import sourceControl from '@vscode/codicons/src/icons/source-control.svg?raw';
import terminal from '@vscode/codicons/src/icons/terminal.svg?raw';
import type { ReactElement } from 'react';

import styles from './Codicon.module.css';

// The desktop application draws its icons from the same Codicons package; the page reads the
// package's own SVG sources while it is built, so a drawn icon is the product's icon.
const SOURCES = {
	add,
	bell,
	check,
	'chevron-down': chevronDown,
	'chevron-right': chevronRight,
	close,
	ellipsis,
	file,
	files,
	folder,
	'folder-opened': folderOpened,
	'layout-sidebar-left': layoutSidebarLeft,
	'layout-sidebar-right': layoutSidebarRight,
	'layout-sidebar-right-off': layoutSidebarRightOff,
	pulse,
	search,
	'settings-gear': settingsGear,
	'source-control': sourceControl,
	terminal,
} as const;

export type CodiconName = keyof typeof SOURCES;

interface IconPath {
	readonly d: string;
	readonly evenOdd: boolean;
}

function attribute(element: string, name: string): string | undefined {
	return new RegExp(`\\s${name}="([^"]*)"`, 'u').exec(element)?.[1];
}

function parse(source: string): { viewBox: string; paths: readonly IconPath[] } {
	const viewBox = attribute(/<svg[^>]*>/u.exec(source)?.[0] ?? '', 'viewBox') ?? '0 0 16 16';
	const paths = [...source.matchAll(/<path[^>]*>/gu)].map(([element]) => ({
		d: attribute(element, 'd') ?? '',
		evenOdd: attribute(element, 'fill-rule') === 'evenodd',
	}));
	return { viewBox, paths };
}

/**
 * A Codicon as the product draws it: 14 px, or 12 px for a disclosure chevron, in the current
 * text color; or 20 px, `large`, beside the page's own words. It is decoration and hidden from
 * assistive technology.
 */
export function Codicon({
	name,
	size = 'regular',
}: {
	name: CodiconName;
	size?: 'regular' | 'disclosure' | 'large';
}): ReactElement {
	const { viewBox, paths } = parse(SOURCES[name]);
	return (
		<svg
			className={styles[size === 'regular' ? 'icon' : size]}
			viewBox={viewBox}
			aria-hidden='true'
		>
			{paths.map(({ d, evenOdd }) => (
				<path key={d} d={d} fillRule={evenOdd ? 'evenodd' : undefined} />
			))}
		</svg>
	);
}
