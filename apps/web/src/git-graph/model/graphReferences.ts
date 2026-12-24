import type { GitGraph, GitGraphRef } from '../../file-session';

const HEADS = 'refs/heads/';
const REMOTES = 'refs/remotes/';
const TAGS = 'refs/tags/';

/** What a repository's main branch is usually called, the likeliest first. */
const MAIN_NAMES = ['main', 'master', 'trunk', 'develop', 'dev'];

type GraphReferenceKind = 'branch' | 'remote-branch' | 'tag';

/** A branch, remote branch or tag, with its name taken apart. */
export interface GraphReference extends GitGraphRef {
	readonly kind: GraphReferenceKind;
	/** The name without its remote, such as `main` of `origin/main`. */
	readonly local: string;
	/** The remote of a remote branch; null for any other. */
	readonly remote: string | null;
	/** The name people know it by, such as `main` or `origin/main`. */
	readonly short: string;
}

/**
 * What a row shows for the references on its commit: a tag, or a branch with the remote branches of
 * the same name that are at the same commit, which one label stands for.
 */
export interface GraphLabel {
	/** Whether it is the branch checked out here. */
	readonly current: boolean;
	readonly reference: GraphReference;
	/** The remote branches it stands for besides itself. */
	readonly remotes: readonly GraphReference[];
}

/** A repository's references as the graph names and orders them. */
export interface GraphReferences {
	readonly all: readonly GraphReference[];
	readonly byName: ReadonlyMap<string, GraphReference>;
	/** The branch checked out; null for a detached or unborn `HEAD`. */
	readonly current: GraphReference | null;
	/** The labels on each commit, by its name, the most telling first. */
	readonly labels: ReadonlyMap<string, readonly GraphLabel[]>;
	/** The repository's main branch, here and on its remote; empty where none can be told. */
	readonly main: readonly GraphReference[];
}

/** A reference with its name taken apart, the remote by the names the repository gives its remotes. */
function referenceOf(ref: GitGraphRef, remotes: readonly string[]): GraphReference {
	const { name } = ref;
	if (name.startsWith(HEADS)) {
		const short = name.slice(HEADS.length);
		return { ...ref, kind: 'branch', local: short, remote: null, short };
	}
	if (name.startsWith(TAGS)) {
		const short = name.slice(TAGS.length);
		return { ...ref, kind: 'tag', local: short, remote: null, short };
	}
	const short = name.startsWith(REMOTES) ? name.slice(REMOTES.length) : name;
	// A remote's name may hold a slash itself, so the longest one that fits names it.
	const known = remotes
		.filter((remote) => short.startsWith(`${remote}/`))
		.sort((one, other) => other.length - one.length)[0];
	const remote = known ?? short.slice(0, Math.max(short.indexOf('/'), 0));
	return {
		...ref,
		kind: 'remote-branch',
		local: remote === '' ? short : short.slice(remote.length + 1),
		remote,
		short,
	};
}

/** The repository's main branch: what its remote calls so, else the likeliest name it has. */
function mainOf(
	{ remotes }: GitGraph,
	byName: ReadonlyMap<string, GraphReference>,
	all: readonly GraphReference[],
): readonly GraphReference[] {
	const origin = remotes.find(({ name }) => name === 'origin') ?? remotes[0];
	const head = origin?.head === null || origin === undefined ? undefined : byName.get(origin.head);
	const name =
		head?.local ??
		MAIN_NAMES.find(
			(candidate) =>
				byName.has(HEADS + candidate) ||
				(origin !== undefined && byName.has(`${REMOTES}${origin.name}/${candidate}`)),
		);
	if (name === undefined) return [];
	return all.filter(
		({ kind, local, remote }) =>
			local === name &&
			(kind === 'branch' || (kind === 'remote-branch' && remote === origin?.name)),
	);
}

const LABEL_ORDER: readonly GraphReferenceKind[] = ['branch', 'remote-branch', 'tag'];

/** The labels of one commit's references: the branch checked out, the main one, the others. */
function labelsOf(
	on: readonly GraphReference[],
	current: string | null,
	main: ReadonlySet<string>,
): readonly GraphLabel[] {
	const joined = new Set<string>();
	const labels: GraphLabel[] = [];
	for (const reference of on) {
		if (reference.kind !== 'branch') continue;
		const remotes = on.filter(
			({ kind, local, name }) =>
				kind === 'remote-branch' && (local === reference.local || name === reference.upstream),
		);
		for (const { name } of remotes) joined.add(name);
		labels.push({ current: reference.name === current, reference, remotes });
	}
	for (const reference of on) {
		if (reference.kind === 'branch' || joined.has(reference.name)) continue;
		labels.push({ current: false, reference, remotes: [] });
	}
	const rank = ({ current: here, reference: { kind, name } }: GraphLabel): number => {
		if (here) return 0;
		return main.has(name) ? 1 : 2 + LABEL_ORDER.indexOf(kind);
	};
	return labels.sort(
		(one, other) =>
			rank(one) - rank(other) ||
			other.reference.timeMs - one.reference.timeMs ||
			one.reference.short.localeCompare(other.reference.short, undefined, { numeric: true }),
	);
}

/** Names and orders a graph's references. */
export function graphReferences(graph: GitGraph): GraphReferences {
	const remotes = graph.remotes.map(({ name }) => name);
	const all = graph.refs.map((ref) => referenceOf(ref, remotes));
	const byName = new Map(all.map((reference) => [reference.name, reference]));
	const main = mainOf(graph, byName, all);
	const mainNames = new Set(main.map(({ name }) => name));
	const { branch } = graph.head;
	const on = new Map<string, GraphReference[]>();
	for (const reference of all) {
		const others = on.get(reference.commit);
		if (others === undefined) on.set(reference.commit, [reference]);
		else others.push(reference);
	}
	return {
		all,
		byName,
		current: branch === null ? null : (byName.get(branch) ?? null),
		labels: new Map(
			[...on].map(([commit, references]) => [commit, labelsOf(references, branch, mainNames)]),
		),
		main,
	};
}
