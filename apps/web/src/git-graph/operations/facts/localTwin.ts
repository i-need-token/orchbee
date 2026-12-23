import type { GraphReference } from '../../model/graphReferences';
import type { ReadHistory } from '../../model/shown-history';

/** What a remote branch is called here. */
export type LocalTwin =
	/** The branch that follows it, or one of its name that has nothing of its own. */
	| { readonly branch: GraphReference; readonly kind: 'local' }
	/** There is none yet. */
	| { readonly kind: 'none' }
	/** Another branch has its name, with commits of its own. */
	| { readonly kind: 'taken'; readonly name: string };

export function localTwin(
	{ distances, references }: ReadHistory,
	remote: GraphReference,
): LocalTwin {
	const branches = references.all.filter(({ kind }) => kind === 'branch');
	const following = branches.filter(({ upstream }) => upstream === remote.name);
	// Of several that follow it, the one of its name is the one people mean.
	const branch = following.find(({ short }) => short === remote.local) ?? following[0];
	if (branch !== undefined) return { branch, kind: 'local' };
	const alike = branches.find(({ short }) => short === remote.local);
	if (alike === undefined) return { kind: 'none' };
	return distances.between(alike.commit, remote.commit)?.ahead === 0
		? { branch: alike, kind: 'local' }
		: { kind: 'taken', name: remote.local };
}
