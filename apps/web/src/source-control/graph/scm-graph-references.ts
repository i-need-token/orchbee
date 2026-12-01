import type { GitRef, GitRepositorySummary } from '../../file-session';

/** What the graph shows of a branch, remote branch or tag, or of the commit a detached `HEAD` is on. */
export interface ScmGraphReference {
	/** The commit it is on; null for a branch without commits. */
	readonly commit: string | null;
	/** Its full name, such as `refs/heads/main`; the hash of a commit without one. */
	readonly id: string;
	readonly kind: 'commit' | GitRef['type'];
	readonly name: string;
}

/** A reference as Git decorates its commit. */
export interface ScmGraphDecoration extends ScmGraphReference {
	/** Whether it is the branch `HEAD` is on. */
	readonly current: boolean;
	readonly kind: GitRef['type'];
}

/** What VS Code's Git tells the graph of `HEAD`. */
export interface ScmGraphHead {
	/** The branch the current one is based on, where it differs from the current one's remote one. */
	readonly base: ScmGraphReference | null;
	/** The branch, tag or commit `HEAD` is on. */
	readonly current: ScmGraphReference | null;
	/** The current branch's remote one. */
	readonly remote: ScmGraphReference | null;
}

/** What names the remote's default branch, which the graph's rows leave out. */
const REMOTE_HEAD = 'origin/HEAD';

const PREFIXES: Readonly<Record<GitRef['type'], string>> = {
	head: 'refs/heads/',
	'remote-head': 'refs/remotes/',
	tag: 'refs/tags/',
};

const KINDS: readonly GitRef['type'][] = ['head', 'remote-head', 'tag'];

const CURRENT = 'HEAD -> ';
const TAG = 'tag: ';

const NOWHERE: ScmGraphHead = { base: null, current: null, remote: null };

export function scmGraphReference({
	commit,
	name,
	type,
}: Pick<GitRef, 'commit' | 'name' | 'type'>): ScmGraphReference & {
	readonly kind: GitRef['type'];
} {
	return { commit, id: `${PREFIXES[type]}${name}`, kind: type, name };
}

/** The branch, remote branch or tag a full name stands for; null for another name. */
export function scmGraphReferenceOf(id: string): Pick<GitRef, 'name' | 'type'> | null {
	const type = KINDS.find((each) => id.startsWith(PREFIXES[each]));
	return type === undefined ? null : { name: id.slice(PREFIXES[type].length), type };
}

/** The references on a commit, the branches first, then the remote ones and the tags, by name. */
export function scmGraphDecorations(
	commit: string,
	refs: readonly string[],
): readonly ScmGraphDecoration[] {
	const decorations = refs.flatMap((ref): ScmGraphDecoration[] => {
		const current = ref.startsWith(CURRENT);
		const id = current
			? ref.slice(CURRENT.length)
			: ref.slice(ref.startsWith(TAG) ? TAG.length : 0);
		const named = scmGraphReferenceOf(id);
		if (named === null) return [];
		const { name, type: kind } = named;
		if (kind === 'remote-head' && name === REMOTE_HEAD) return [];
		return [{ commit, current, id, kind, name }];
	});
	return decorations.sort(
		(one, other) =>
			KINDS.indexOf(one.kind) - KINDS.indexOf(other.kind) || one.name.localeCompare(other.name),
	);
}

/** The remote's default branch, which `origin/HEAD` names by the commit the two share. */
function defaultBranch(refs: readonly GitRef[]): GitRef | null {
	const named = refs.find(({ name, type }) => type === 'remote-head' && name === REMOTE_HEAD);
	if (named === undefined) return null;
	const candidates = refs.filter(
		({ commit, name, type }) =>
			type === 'remote-head' &&
			name !== REMOTE_HEAD &&
			name.startsWith('origin/') &&
			commit === named.commit,
	);
	return (
		candidates.find(({ name }) => name === 'origin/main') ??
		candidates.find(({ name }) => name === 'origin/master') ??
		candidates[0] ??
		null
	);
}

/** Where `HEAD` is among a repository's references. */
export function scmGraphHead(
	{ head, upstream }: Pick<GitRepositorySummary, 'head' | 'upstream'>,
	refs: readonly GitRef[],
): ScmGraphHead {
	if (head.branch === null || head.detached) {
		const { commit } = head;
		if (commit === null) return NOWHERE;
		const tag = refs.find((ref) => ref.type === 'tag' && ref.commit === commit);
		const current =
			tag === undefined
				? ({ commit, id: commit, kind: 'commit', name: commit } as const)
				: scmGraphReference(tag);
		return { ...NOWHERE, current };
	}
	const named = (type: GitRef['type'], name: string): GitRef | undefined =>
		refs.find((ref) => ref.type === type && ref.name === name);
	const followed =
		upstream === null
			? undefined
			: (named('remote-head', upstream.name) ?? named('head', upstream.name));
	const remote = followed === undefined ? null : scmGraphReference(followed);
	const origin = defaultBranch(refs);
	const base = origin === null ? null : scmGraphReference(origin);
	return {
		base: base?.id === remote?.id ? null : base,
		current: {
			commit: head.commit,
			id: `${PREFIXES.head}${head.branch}`,
			kind: 'head',
			name: head.branch,
		},
		remote,
	};
}
