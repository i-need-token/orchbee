import { filePathKey, filePathName, filePathParent, isFilePathWithin } from '../../file-session';
import type { FileTabInput, FileTabSide } from '../file-tab-inputs';
import type { FileTabPlace } from './file-tab-labels';

/** A segment of a file's path, as VS Code's breadcrumbs show it: the file, or a folder on the way. */
export interface FileBreadcrumb {
	readonly directory: boolean;
	readonly name: string;
	readonly path: string;
}

/** The path a tab's breadcrumbs name. */
export interface FileBreadcrumbsPath {
	readonly path: string;
	/** It shows from its drive or root, even inside the Workspace's root. */
	readonly whole: boolean;
}

/** The path of a change's right side; null for a side that is no file of its own. */
function changePath(right: FileTabSide): FileBreadcrumbsPath | null {
	switch (right.kind) {
		case 'file':
			return { path: right.resource.path, whole: false };
		case 'empty':
		case 'git':
		case 'history':
			return { path: right.resource.path, whole: true };
		case 'conflicts':
		case 'disk':
		case 'replace':
		case 'untitled':
			return null;
	}
}

/**
 * The path a tab's breadcrumbs name, as VS Code's do for the editor's file: a change's right side. A
 * version that Git or Local History keeps is in no folder of the Workspace, so its path shows whole,
 * as VS Code's file systems for both have it. Null for a tab that shows no file, and no breadcrumbs.
 */
export function fileBreadcrumbsPath(input: FileTabInput): FileBreadcrumbsPath | null {
	switch (input.kind) {
		case 'change':
			return changePath(input.right);
		case 'commit-message':
		case 'file':
		case 'search-file':
			return { path: input.resource.path, whole: false };
		case 'commit-diff':
		case 'git-graph':
		case 'git-output':
		case 'markdown-preview':
		case 'multi-diff':
		case 'search-editor':
		case 'stash-diff':
		case 'untitled':
			return null;
	}
}

/** Whether a path has no segment of its own: the root, or the server of a Windows share. */
function isAboveSegments(path: string, rules: FileTabPlace['rules']): boolean {
	if (path === rules.separator) return true;
	return rules.os === 'windows' && filePathParent(path, rules) === rules.separator;
}

/**
 * A path's segments, outermost first: below the Workspace's root, which shows no segment of its own,
 * as in VS Code's window of one folder, and from the drive, the share or the root anywhere else.
 */
export function fileBreadcrumbs(
	{ path, whole }: FileBreadcrumbsPath,
	{ root, rules }: FileTabPlace,
): readonly FileBreadcrumb[] {
	const top =
		whole || root === null || !isFilePathWithin(path, root, rules)
			? null
			: filePathKey(root, rules);
	const segments: FileBreadcrumb[] = [];
	let current: string | null = path;
	while (
		current !== null &&
		!isAboveSegments(current, rules) &&
		filePathKey(current, rules) !== top
	) {
		segments.unshift({
			directory: segments.length > 0,
			// A drive's root has no name of its own.
			name: filePathName(current, rules) || current.slice(0, -1).toUpperCase(),
			path: current,
		});
		current = filePathParent(current, rules);
	}
	return segments;
}
