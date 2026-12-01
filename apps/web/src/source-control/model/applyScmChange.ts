import type { ScmResource, ScmResourceGroups, ScmResourceStatus } from './scm-resource';

/** A Git change that ran, of the kinds VS Code's optimistic update knows. */
export type ScmRanChange =
	| { readonly all: 'all' | 'none' | 'tracked'; readonly op: 'commit' }
	| { readonly op: 'clean' | 'discard' | 'stage' | 'unstage'; readonly paths: readonly string[] };

/** What staging most likely leaves a change as; a type change the index holds has no row. */
const STAGED: Readonly<Partial<Record<ScmResourceStatus, ScmResourceStatus>>> = {
	'added-by-them': 'index-added',
	'added-by-us': 'index-modified',
	'both-added': 'index-modified',
	'both-deleted': 'index-deleted',
	'both-modified': 'index-modified',
	deleted: 'index-deleted',
	'deleted-by-them': 'index-modified',
	'deleted-by-us': 'index-added',
	'intent-to-add': 'index-added',
	'intent-to-rename': 'index-renamed',
	modified: 'index-modified',
	untracked: 'index-added',
};

/** What unstaging leaves a staged change as, of a path with no other change. */
const UNSTAGED: Readonly<Partial<Record<ScmResourceStatus, ScmResourceStatus>>> = {
	'index-added': 'untracked',
	'index-copied': 'untracked',
	'index-deleted': 'deleted',
	'index-modified': 'modified',
	'index-renamed': 'untracked',
};

function staged(groups: ScmResourceGroups, paths: ReadonlySet<string>): ScmResourceGroups {
	const index = [...groups.index];
	const held = new Set(index.map(({ path }) => path));
	const left = (resources: readonly ScmResource[]): readonly ScmResource[] =>
		resources.filter((resource) => {
			if (!paths.has(resource.path)) return true;
			const status = STAGED[resource.status];
			if (status !== undefined && !held.has(resource.path)) {
				held.add(resource.path);
				const original = status === 'index-renamed' ? resource.original : null;
				index.push({ ...resource, group: 'index', original, status });
			}
			return false;
		});
	return { merge: left(groups.merge), workingTree: left(groups.workingTree), index };
}

function unstaged(groups: ScmResourceGroups, paths: ReadonlySet<string>): ScmResourceGroups {
	const index: ScmResource[] = [];
	const back = new Map<string, ScmResource>();
	for (const resource of groups.index) {
		const status = paths.has(resource.path) ? UNSTAGED[resource.status] : undefined;
		if (status === undefined) {
			index.push(resource);
			continue;
		}
		back.set(resource.path, { ...resource, group: 'workingTree', original: null, status });
		// Only a rename's new path leaves the index, where its source stays deleted.
		if (resource.status === 'index-renamed' && resource.original !== null) {
			index.push({
				...resource,
				original: null,
				path: resource.original,
				status: 'index-deleted',
			});
		}
	}
	const workingTree = groups.workingTree.flatMap((resource) => {
		const returned = back.get(resource.path);
		if (returned === undefined) return [resource];
		back.delete(resource.path);
		// What the index no longer holds is untracked, or gone where the working tree has no file.
		if (returned.status !== 'untracked') return [resource];
		return resource.status === 'deleted' ? [] : [returned];
	});
	return { ...groups, index, workingTree: [...workingTree, ...back.values()] };
}

/** The groups as a change that ran most likely leaves them, until a status read after it says. */
export function applyScmChange(groups: ScmResourceGroups, change: ScmRanChange): ScmResourceGroups {
	switch (change.op) {
		case 'clean':
		case 'discard': {
			const paths = new Set(change.paths);
			return { ...groups, workingTree: groups.workingTree.filter(({ path }) => !paths.has(path)) };
		}
		case 'commit': {
			const workingTree = groups.workingTree.filter(
				({ status }) =>
					change.all === 'none' || (change.all === 'tracked' && status === 'untracked'),
			);
			return { index: [], merge: [], workingTree };
		}
		case 'stage':
			return staged(groups, new Set(change.paths));
		case 'unstage':
			return unstaged(groups, new Set(change.paths));
	}
}
