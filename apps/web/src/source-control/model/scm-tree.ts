import {
	compareFilePaths,
	fileFolders,
	type FileFolderEntries,
	type FileNameComparer,
} from '../../file-session';
import type { VirtualTreeSource } from '../../virtual-tree';
import {
	SCM_GROUP_IDS,
	type ScmGroupId,
	type ScmResource,
	type ScmResourceGroups,
	type ScmResourceStatus,
} from './scm-resource';
import type { ScmViewMode, ScmViewSortKey } from './scm-view-state';
import { scmNameOf } from './scmNameOf';

/** One repository as the Changes tree shows it. */
interface ScmTreeRepository {
	/** Whether VS Code's action button shows below the commit input. */
	readonly button: boolean;
	/** The groups at the repository's latest read status; null before the first. */
	readonly groups: ScmResourceGroups | null;
	/** The commit input's height in CSS pixels, which its row's height follows. */
	readonly inputHeight: number;
	readonly repository: string;
}

/** What the Changes tree shows now: the visible repositories, in order, and how to list rows. */
export interface ScmTreeSnapshot {
	readonly options: ScmTreeOptions;
	readonly repositories: readonly ScmTreeRepository[];
}

/** A row of the Changes tree, or the tree's input. */
export type ScmTreeItem =
	| { readonly kind: 'workspace' }
	| { readonly kind: 'repository'; readonly repository: string }
	/** The commit input; a new height is a new item, so the tree reads its row's height again. */
	| { readonly height: number; readonly kind: 'input'; readonly repository: string }
	| { readonly kind: 'button'; readonly repository: string }
	| {
			readonly group: ScmGroupId;
			readonly kind: 'group';
			readonly repository: string;
			readonly resources: readonly ScmResource[];
	  }
	| {
			readonly children: readonly ScmTreeItem[];
			readonly group: ScmGroupId;
			readonly kind: 'folder';
			/** The folders a compact row stands for, outermost first; one name without compaction. */
			readonly names: readonly string[];
			/** The innermost folder's path. */
			readonly path: string;
			readonly repository: string;
	  }
	| {
			readonly kind: 'resource';
			readonly name: string;
			readonly repository: string;
			readonly resource: ScmResource;
	  };

interface ScmTreeOptions {
	/** VS Code's `compareFileNames` for the locale: numeric, ignoring case and accents. */
	readonly compareNames: FileNameComparer;
	readonly mode: ScmViewMode;
	/** The Worker's separator. */
	readonly separator: '/' | '\\';
	/** The list's order; a tree always sorts by name, folders first. */
	readonly sortKey: ScmViewSortKey;
	/** A status's hover text, which Sort by Status compares as VS Code does. */
	readonly statusText: (status: ScmResourceStatus) => string;
}

/** The tree's input, whose children are the top-level rows. */
export const SCM_TREE_INPUT: ScmTreeItem = { kind: 'workspace' };

function listItems(
	repository: string,
	resources: readonly ScmResource[],
	options: ScmTreeOptions,
): ScmTreeItem[] {
	const { compareNames, separator, sortKey, statusText } = options;
	const items = resources.map((resource) => ({
		kind: 'resource' as const,
		name: scmNameOf(resource.path, separator),
		repository,
		resource,
	}));
	return items.sort((one, other) => {
		if (sortKey === 'name') return compareNames(one.name, other.name);
		if (sortKey === 'status') {
			const oneText = statusText(one.resource.status);
			const otherText = statusText(other.resource.status);
			if (oneText !== otherText) return oneText < otherText ? -1 : 1;
		}
		return compareFilePaths(one.resource.path, other.resource.path, separator, compareNames);
	});
}

/** A folder's rows: its folders, then its files. */
function folderItems(
	{ files, folders }: FileFolderEntries<ScmResource>,
	repository: string,
	group: ScmGroupId,
): ScmTreeItem[] {
	return [
		...folders.map(
			(folder): ScmTreeItem => ({
				children: folderItems(folder, repository, group),
				group,
				kind: 'folder',
				names: folder.names,
				path: folder.path,
				repository,
			}),
		),
		...files.map(
			({ file, name }): ScmTreeItem => ({ kind: 'resource', name, repository, resource: file }),
		),
	];
}

function treeItems(
	repository: string,
	group: ScmGroupId,
	resources: readonly ScmResource[],
	{ compareNames, separator }: ScmTreeOptions,
): ScmTreeItem[] {
	const folders = fileFolders(repository, resources, {
		compareNames,
		pathOf: ({ path }) => path,
		separator,
	});
	return folderItems(folders, repository, group);
}

/** A row's identity: unique across the tree, so one path can show in two groups. */
function scmTreeItemKey(item: ScmTreeItem): string {
	switch (item.kind) {
		case 'workspace':
			return 'workspace';
		case 'repository':
			return `repository\0${item.repository}`;
		case 'input':
			return `input\0${item.repository}`;
		case 'button':
			return `button\0${item.repository}`;
		case 'group':
			return `group\0${item.repository}\0${item.group}`;
		case 'folder':
			return `folder\0${item.repository}\0${item.group}\0${item.path}`;
		case 'resource':
			return `resource\0${item.repository}\0${item.resource.group}\0${item.resource.path}`;
	}
}

/**
 * A repository's rows as VS Code's Changes view lists them: the commit input, the action button
 * when there is one, and the groups. Groups show none until the status is read, and none while
 * nothing changed, unless the repository is the only one and has no button. Otherwise Merge Changes
 * and Staged Changes show only with rows, and Changes always, as Git's groups hide when empty except
 * that one.
 */
function repositoryItems(repository: ScmTreeRepository, single: boolean): ScmTreeItem[] {
	const { button, groups, inputHeight } = repository;
	const items: ScmTreeItem[] = [
		{ height: inputHeight, kind: 'input', repository: repository.repository },
	];
	if (button) items.push({ kind: 'button', repository: repository.repository });
	if (groups === null) return items;
	const changed = SCM_GROUP_IDS.some((group) => groups[group].length > 0);
	if (!changed && (!single || button)) return items;
	for (const group of SCM_GROUP_IDS) {
		if (group !== 'workingTree' && groups[group].length === 0) continue;
		items.push({
			group,
			kind: 'group',
			repository: repository.repository,
			resources: groups[group],
		});
	}
	return items;
}

/** The rows that hold a change, outermost first, and its own last; none where the tree lists it not. */
export function scmRowsTo(
	source: ScmTreeSource,
	repository: string,
	resource: ScmResource,
): readonly ScmTreeItem[] {
	const leads = (item: ScmTreeItem): boolean => {
		switch (item.kind) {
			case 'repository':
				return item.repository === repository;
			case 'group':
				return item.repository === repository && item.group === resource.group;
			case 'folder':
				return resource.path.startsWith(item.path);
			case 'resource':
				return item.resource === resource;
			default:
				return false;
		}
	};
	const find = (item: ScmTreeItem): readonly ScmTreeItem[] => {
		for (const child of source.children(item)) {
			if (!leads(child)) continue;
			if (child.kind === 'resource') return [child];
			const rows = find(child);
			if (rows.length > 0) return [child, ...rows];
		}
		return [];
	};
	return find(SCM_TREE_INPUT);
}

/** The Changes tree's source, whose children are always at hand. */
export interface ScmTreeSource extends VirtualTreeSource<string, ScmTreeItem> {
	readonly children: (item: ScmTreeItem) => readonly ScmTreeItem[];
}

/**
 * The Changes tree's source over whatever `snapshot` returns when the model asks, so the view
 * refreshes the model after changing it. One visible repository puts its rows at the top, as
 * VS Code does; several give each a row with its rows beneath. Rows below a group are a sorted
 * list or a compact folder tree. Every answer is at hand, so the rows change in the task that
 * refreshes them.
 */
export function scmTreeSource(snapshot: () => ScmTreeSnapshot): ScmTreeSource {
	const children = (item: ScmTreeItem): readonly ScmTreeItem[] => {
		const { options, repositories } = snapshot();
		switch (item.kind) {
			case 'workspace': {
				const [only] = repositories;
				if (repositories.length === 1 && only !== undefined) return repositoryItems(only, true);
				return repositories.map(({ repository }) => ({ kind: 'repository', repository }));
			}
			case 'repository': {
				const repository = repositories.find((entry) => entry.repository === item.repository);
				return repository === undefined ? [] : repositoryItems(repository, false);
			}
			case 'group':
				return options.mode === 'list'
					? listItems(item.repository, item.resources, options)
					: treeItems(item.repository, item.group, item.resources, options);
			case 'folder':
				return item.children;
			case 'input':
			case 'button':
			case 'resource':
				return [];
		}
	};
	return {
		children,
		hasChildren: (item) =>
			item.kind !== 'resource' && item.kind !== 'input' && item.kind !== 'button',
		key: scmTreeItemKey,
	};
}
