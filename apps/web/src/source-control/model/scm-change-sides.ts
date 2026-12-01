import { sourceControlMessages, type IntlShape } from '@orchbee/i18n';

import type { FileChangeSide, FileTabChange } from '../../file-overlay';
import {
	filePathChild,
	filePathKey,
	filePathParent,
	isFilePathWithin,
	relativeFilePath,
	type FilePathRules,
	type FileResource,
	type GitRepositorySummary,
} from '../../file-session';
import type { ScmResource, ScmResourceStatus } from './scm-resource';

/** The version or state a change's tab names after the file's name, as VS Code's Git titles it. */
type ScmChangeTitle =
	| 'deleted'
	| 'index'
	| 'intentToAdd'
	| 'ours'
	| 'theirs'
	| 'typeChanged'
	| 'workingTree';

/**
 * A change as VS Code's Git resolves it: the left and right sides its click compares, each null
 * where the change has none, and its title. The multi-diff compares `original` with `modified`,
 * which differ from the sides only where the right side is the version a deletion left.
 */
export interface ScmChangeSides {
	readonly left: FileChangeSide | null;
	readonly modified: FileChangeSide | null;
	readonly original: FileChangeSide | null;
	readonly right: FileChangeSide | null;
	readonly title: ScmChangeTitle | null;
}

/** VS Code's `getTitle`; a state without one titles its tab with the file's name alone. */
function titleOf(status: ScmResourceStatus): ScmChangeTitle | null {
	switch (status) {
		case 'index-added':
		case 'index-modified':
		case 'index-renamed':
			return 'index';
		case 'both-added':
		case 'both-modified':
		case 'modified':
			return 'workingTree';
		case 'deleted':
		case 'index-deleted':
			return 'deleted';
		case 'deleted-by-them':
			return 'ours';
		case 'deleted-by-us':
			return 'theirs';
		case 'intent-to-add':
		case 'intent-to-rename':
			return 'intentToAdd';
		case 'type-changed':
			return 'typeChanged';
		default:
			return null;
	}
}

/**
 * A change's sides by VS Code's `ResourceCommandResolver`. The index stands for VS Code's `~`, which
 * reads the index where the path is staged and `HEAD` otherwise, the same content. A submodule's
 * change has the text of its diff as its one side.
 */
export function scmChangeSides(
	resource: ScmResource,
	repository: string,
	rules: FilePathRules,
): ScmChangeSides {
	const side = (
		path: string,
		ref:
			| 'HEAD'
			| 'base'
			| 'index'
			| 'ours'
			| 'submodule-index'
			| 'submodule-worktree'
			| 'theirs'
			| null,
	): FileChangeSide => {
		const fileResource = { key: filePathKey(path, rules), path };
		return ref === null
			? { kind: 'file', resource: fileResource }
			: { kind: 'git', ref, repository, resource: fileResource };
	};
	const { group, original, path, status, submodule } = resource;
	if (submodule) {
		const change = side(path, group === 'index' ? 'submodule-index' : 'submodule-worktree');
		return { left: null, modified: change, original: null, right: change, title: titleOf(status) };
	}
	let left: FileChangeSide | null = null;
	let right: FileChangeSide | null = null;
	// Whether the right side is the version a deletion left, which the multi-diff compares as the
	// original with nothing.
	let removed = false;
	switch (status) {
		case 'index-modified':
		case 'index-renamed':
			left = side(original ?? path, 'HEAD');
			right = side(path, 'index');
			break;
		case 'index-added':
		case 'index-copied':
			right = side(path, 'index');
			break;
		case 'index-deleted':
		case 'deleted':
			right = side(path, 'HEAD');
			removed = true;
			break;
		case 'modified':
			left = side(path, 'index');
			right = side(path, null);
			break;
		case 'deleted-by-them':
			left = side(path, 'base');
			right = side(path, 'ours');
			break;
		case 'deleted-by-us':
			left = side(path, 'base');
			right = side(path, 'theirs');
			break;
		case 'intent-to-rename':
		case 'type-changed':
			left = side(original ?? path, 'HEAD');
			right = side(path, null);
			break;
		case 'both-added':
		case 'both-modified':
		case 'ignored':
		case 'intent-to-add':
		case 'untracked':
			right = side(path, null);
			break;
		default:
			break;
	}
	return {
		left,
		modified: removed ? null : right,
		original: left ?? (removed ? right : null),
		right,
		title: titleOf(status),
	};
}

/**
 * Whether a tab that shows `side` shows a change: the working tree's file is of each of its path's
 * changes, and a version of a file is of the change that opens it.
 */
export function showsScmChange(
	side: FileChangeSide,
	resource: ScmResource,
	repository: string,
	rules: FilePathRules,
): boolean {
	if (filePathKey(resource.path, rules) !== side.resource.key) return false;
	if (side.kind === 'file') return true;
	if (side.kind !== 'git' || side.repository !== repository) return false;
	const { right } = scmChangeSides(resource, repository, rules);
	return right?.kind === 'git' && right.ref === side.ref;
}

/** How a change opens: as the tab of a diff or a version, or as the working tree's file itself. */
export type ScmChangeOpening =
	| { readonly change: FileTabChange }
	| { readonly resource: FileResource };

/** A tab of `side` alone, titled with the file's name and the version it shows. */
function versionTab(side: FileChangeSide, title: string): FileTabChange {
	return { kind: 'change', left: null, right: side, title };
}

function changeTitle(
	resource: ScmResource,
	version: ScmChangeTitle | 'head' | null,
	rules: FilePathRules,
	intl: IntlShape,
): string {
	const { path } = resource;
	const name = path.slice(path.lastIndexOf(rules.separator) + 1);
	return version === null
		? name
		: intl.formatMessage(sourceControlMessages.changeTitle, { name, version });
}

/**
 * What VS Code's click on a change opens: the diff of its sides under VS Code's title, the one
 * version a change without a left side shows, or the file itself where that version is the working
 * tree's file; null for a change with neither side, as one both branches deleted.
 */
export function scmChangeOpening(
	resource: ScmResource,
	repository: string,
	rules: FilePathRules,
	intl: IntlShape,
): ScmChangeOpening | null {
	const { left, right, title } = scmChangeSides(resource, repository, rules);
	if (right === null) return null;
	if (left === null && right.kind === 'file') return { resource: right.resource };
	const text = changeTitle(resource, title, rules, intl);
	return {
		change: left === null ? versionTab(right, text) : { kind: 'change', left, right, title: text },
	};
}

/** What VS Code's Compare with Workspace opens for a change of a linked worktree. */
interface ScmMainCheckoutComparison {
	/** What opens where the main checkout has no such file: the change's right side alone. */
	readonly alone: ScmChangeOpening;
	/** The file the main checkout has at the change's place. */
	readonly file: FileResource;
	/** What opens where it has: that file compared with the change's right side. */
	readonly opening: ScmChangeOpening;
}

/**
 * A change's comparison with the main checkout, the folder that holds the Git directory its worktree
 * shares; null for a change of no linked worktree, or without a version to compare.
 */
export function scmMainCheckoutComparison(
	resource: ScmResource,
	{ commonDirectory, repository }: GitRepositorySummary,
	rules: FilePathRules,
	intl: IntlShape,
): ScmMainCheckoutComparison | null {
	const { right, title } = scmChangeSides(resource, repository, rules);
	const main = commonDirectory === null ? null : filePathParent(commonDirectory, rules);
	if (right === null || main === null || !isFilePathWithin(resource.path, repository, rules)) {
		return null;
	}
	const path = filePathChild(main, relativeFilePath(resource.path, repository, rules), rules);
	const file = { key: filePathKey(path, rules), path };
	const text = changeTitle(resource, title, rules, intl);
	return {
		alone:
			right.kind === 'file' ? { resource: right.resource } : { change: versionTab(right, text) },
		file,
		opening: {
			change: { kind: 'change', left: { kind: 'file', resource: file }, right, title: text },
		},
	};
}

/**
 * VS Code's Open File (HEAD): the left side its diff compares, alone, read-only, titled `(HEAD)`
 * whichever version that is; null where the change has no left side.
 */
export function scmHeadFileTab(
	resource: ScmResource,
	repository: string,
	rules: FilePathRules,
	intl: IntlShape,
): FileTabChange | null {
	const { left } = scmChangeSides(resource, repository, rules);
	return left === null ? null : versionTab(left, changeTitle(resource, 'head', rules, intl));
}
