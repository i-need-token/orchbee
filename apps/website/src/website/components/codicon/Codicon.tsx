import add from '@vscode/codicons/src/icons/add.svg?raw';
import arrowDown from '@vscode/codicons/src/icons/arrow-down.svg?raw';
import arrowLeft from '@vscode/codicons/src/icons/arrow-left.svg?raw';
import arrowRight from '@vscode/codicons/src/icons/arrow-right.svg?raw';
import arrowUp from '@vscode/codicons/src/icons/arrow-up.svg?raw';
import check from '@vscode/codicons/src/icons/check.svg?raw';
import chevronDown from '@vscode/codicons/src/icons/chevron-down.svg?raw';
import chevronRight from '@vscode/codicons/src/icons/chevron-right.svg?raw';
import close from '@vscode/codicons/src/icons/close.svg?raw';
import cloud from '@vscode/codicons/src/icons/cloud.svg?raw';
import cloudUpload from '@vscode/codicons/src/icons/cloud-upload.svg?raw';
import copy from '@vscode/codicons/src/icons/copy.svg?raw';
import debugStop from '@vscode/codicons/src/icons/debug-stop.svg?raw';
import edit from '@vscode/codicons/src/icons/edit.svg?raw';
import ellipsis from '@vscode/codicons/src/icons/ellipsis.svg?raw';
import files from '@vscode/codicons/src/icons/files.svg?raw';
import filter from '@vscode/codicons/src/icons/filter.svg?raw';
import folder from '@vscode/codicons/src/icons/folder.svg?raw';
import folderOpened from '@vscode/codicons/src/icons/folder-opened.svg?raw';
import gitBranch from '@vscode/codicons/src/icons/git-branch.svg?raw';
import gitBranchChanges from '@vscode/codicons/src/icons/git-branch-changes.svg?raw';
import gitFetch from '@vscode/codicons/src/icons/git-fetch.svg?raw';
import globe from '@vscode/codicons/src/icons/globe.svg?raw';
import goToFile from '@vscode/codicons/src/icons/go-to-file.svg?raw';
import gripper from '@vscode/codicons/src/icons/gripper.svg?raw';
import inspect from '@vscode/codicons/src/icons/inspect.svg?raw';
import layoutSidebarLeft from '@vscode/codicons/src/icons/layout-sidebar-left.svg?raw';
import layoutSidebarLeftOff from '@vscode/codicons/src/icons/layout-sidebar-left-off.svg?raw';
import layoutSidebarRight from '@vscode/codicons/src/icons/layout-sidebar-right.svg?raw';
import layoutSidebarRightOff from '@vscode/codicons/src/icons/layout-sidebar-right-off.svg?raw';
import linkExternal from '@vscode/codicons/src/icons/link-external.svg?raw';
import loading from '@vscode/codicons/src/icons/loading.svg?raw';
import openInWindow from '@vscode/codicons/src/icons/open-in-window.svg?raw';
import plug from '@vscode/codicons/src/icons/plug.svg?raw';
import refresh from '@vscode/codicons/src/icons/refresh.svg?raw';
import repo from '@vscode/codicons/src/icons/repo.svg?raw';
import repoPull from '@vscode/codicons/src/icons/repo-pull.svg?raw';
import robot from '@vscode/codicons/src/icons/robot.svg?raw';
import screenFull from '@vscode/codicons/src/icons/screen-full.svg?raw';
import search from '@vscode/codicons/src/icons/search.svg?raw';
import settingsGear from '@vscode/codicons/src/icons/settings-gear.svg?raw';
import sourceControl from '@vscode/codicons/src/icons/source-control.svg?raw';
import splitHorizontal from '@vscode/codicons/src/icons/split-horizontal.svg?raw';
import sync from '@vscode/codicons/src/icons/sync.svg?raw';
import terminal from '@vscode/codicons/src/icons/terminal.svg?raw';
import trash from '@vscode/codicons/src/icons/trash.svg?raw';
import typeHierarchySub from '@vscode/codicons/src/icons/type-hierarchy-sub.svg?raw';
import worktree from '@vscode/codicons/src/icons/worktree.svg?raw';
import type { ReactElement } from 'react';

import styles from './Codicon.module.css';

// The desktop application draws its icons from the same Codicons package; the page reads the
// package's own SVG sources while it is built, so a drawn icon is the product's icon.
const SOURCES = {
	add,
	'arrow-down': arrowDown,
	'arrow-left': arrowLeft,
	'arrow-right': arrowRight,
	'arrow-up': arrowUp,
	check,
	'chevron-down': chevronDown,
	'chevron-right': chevronRight,
	close,
	cloud,
	'cloud-upload': cloudUpload,
	copy,
	edit,
	ellipsis,
	files,
	filter,
	folder,
	'folder-opened': folderOpened,
	'git-branch': gitBranch,
	'git-branch-changes': gitBranchChanges,
	'git-fetch': gitFetch,
	globe,
	'go-to-file': goToFile,
	gripper,
	inspect,
	'layout-sidebar-left': layoutSidebarLeft,
	'layout-sidebar-left-off': layoutSidebarLeftOff,
	'layout-sidebar-right': layoutSidebarRight,
	'layout-sidebar-right-off': layoutSidebarRightOff,
	'link-external': linkExternal,
	loading,
	'open-in-window': openInWindow,
	panels: splitHorizontal,
	plug,
	refresh,
	repo,
	'repo-pull': repoPull,
	robot,
	'screen-full': screenFull,
	search,
	'settings-gear': settingsGear,
	'source-control': sourceControl,
	stop: debugStop,
	sync,
	terminal,
	trash,
	'type-hierarchy-sub': typeHierarchySub,
	worktree,
} as const;

// The product's own picture of a Git history, in the line of the others: a branch that leaves its lane
// and comes back.
const GIT_GRAPH =
	'M2.5 2.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M9.5 8a2 2 0 1 0 4 0a2 2 0 1 0-4 0M2.5 13.5a2 2 0 1 0 4 0a2 2 0 1 0-4 0M4.5 4.5v7M6.5 2.5h2a3 3 0 0 1 3 3V6M11.5 10v.5a3 3 0 0 1-3 3h-2';

export type CodiconName = keyof typeof SOURCES | 'git-graph';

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
	const className = styles[size === 'regular' ? 'icon' : size];
	if (name === 'git-graph')
		return (
			<svg className={className} viewBox='0 0 16 16' aria-hidden='true'>
				<path d={GIT_GRAPH} fill='none' stroke='currentColor' strokeLinecap='round' />
			</svg>
		);
	const { viewBox, paths } = parse(SOURCES[name]);
	return (
		<svg className={className} viewBox={viewBox} aria-hidden='true'>
			{paths.map(({ d, evenOdd }) => (
				<path key={d} d={d} fillRule={evenOdd ? 'evenodd' : undefined} />
			))}
		</svg>
	);
}
