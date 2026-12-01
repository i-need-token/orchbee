/** What a lane, a commit's circle or a reference is drawn in, by the part it plays in VS Code's graph. */
export type ScmGraphColor =
	| 'base'
	| 'current'
	| 'lane-1'
	| 'lane-2'
	| 'lane-3'
	| 'lane-4'
	| 'lane-5'
	| 'remote';

/** A lane between two rows: the row it leads down to, by its id, and its color. */
export interface ScmGraphLane {
	readonly color: ScmGraphColor;
	readonly id: string;
}

/** A commit as the layout reads it, with the references on it. */
interface ScmGraphCommit<Reference extends { readonly id: string }> {
	readonly id: string;
	readonly parents: readonly string[];
	readonly references: readonly Reference[];
}

/** A reference on a row, in the color it shows; null for one the graph's filter leaves out. */
export type ScmGraphBadge<Reference> = Reference & { readonly color: ScmGraphColor | null };

/** One row of the graph: a commit, the one `HEAD` is on, or what is incoming or outgoing. */
export interface ScmGraphRow<Reference extends { readonly id: string }> {
	readonly id: string;
	/** The lanes the row above leads into this one. */
	readonly input: readonly ScmGraphLane[];
	readonly kind: 'commit' | 'head' | 'incoming' | 'outgoing';
	/** The lanes this row leads into the one below. */
	readonly output: readonly ScmGraphLane[];
	readonly parents: readonly string[];
	readonly references: readonly ScmGraphBadge<Reference>[];
}

/** A reference with the commit it is on. */
interface ScmGraphTip {
	readonly commit: string;
	readonly id: string;
}

interface ScmGraphLayout<Reference extends { readonly id: string }> {
	/** The branch the current one is based on. */
	readonly base: { readonly id: string } | null;
	/** Each reference of the filter with its color, or null for the color of the commit it is on. */
	readonly colors: ReadonlyMap<string, ScmGraphColor | null>;
	/** The commits loaded, each above its parents. */
	readonly commits: readonly ScmGraphCommit<Reference>[];
	/** The branch or commit `HEAD` is on. */
	readonly current: ScmGraphTip | null;
	/** Whether the node of the incoming changes may show. */
	readonly incoming: boolean;
	/** The best common ancestor of the current branch and its remote one. */
	readonly mergeBase: string | null;
	/** Whether the node of the outgoing changes may show. */
	readonly outgoing: boolean;
	/** The current branch's remote one. */
	readonly remote: ScmGraphTip | null;
}

/** The ids of the rows that are no commits, which no hash equals. */
const SCM_GRAPH_INCOMING = 'incoming';
const SCM_GRAPH_OUTGOING = 'outgoing';

/** The colors lanes take in turn when no reference names one. */
const LANE_COLORS = ['lane-1', 'lane-2', 'lane-3', 'lane-4', 'lane-5'] as const;

/** The lane a row's circle is on: the first that leads to the row, else a new one at the end. */
export function scmGraphColumn({
	id,
	input,
}: Pick<ScmGraphRow<{ readonly id: string }>, 'id' | 'input'>): number {
	const index = input.findIndex((lane) => lane.id === id);
	return index === -1 ? input.length : index;
}

/** The color of a row's circle: its lane's below it, else above it. */
export function scmGraphCircleColor(
	row: Pick<ScmGraphRow<{ readonly id: string }>, 'id' | 'input' | 'output'>,
): ScmGraphColor {
	const column = scmGraphColumn(row);
	return (row.output[column] ?? row.input[column])?.color ?? 'current';
}

/** The color the first of a commit's references names, if any does. */
function labelColor(
	references: readonly { readonly id: string }[],
	colors: ReadonlyMap<string, ScmGraphColor | null>,
): ScmGraphColor | null {
	for (const { id } of references) {
		const color = colors.get(id) ?? null;
		if (color !== null) return color;
	}
	return null;
}

/**
 * Lays out the graph of a history as VS Code does. Each row takes the lanes of the row above, its
 * first parent takes over its lane, every other lane that led to it ends in it, and its further
 * parents start lanes at the end. The nodes of the incoming and outgoing changes come last, since
 * they take lanes the commits laid out.
 */
export function layScmGraph<Reference extends { readonly id: string }>({
	base,
	colors,
	commits,
	current,
	incoming,
	mergeBase,
	outgoing,
	remote,
}: ScmGraphLayout<Reference>): readonly ScmGraphRow<Reference>[] {
	const commitsById = new Map(commits.map((commit) => [commit.id, commit]));
	let turn = -1;
	let lanes: readonly ScmGraphLane[] = [];
	const rows = commits.map(({ id, parents, references }): ScmGraphRow<Reference> => {
		const input = lanes;
		const output: ScmGraphLane[] = [];
		const label = labelColor(references, colors);
		const [first] = parents;
		let continued = false;
		if (first !== undefined) {
			for (const lane of input) {
				if (lane.id !== id) {
					output.push(lane);
				} else if (!continued) {
					output.push({ color: label ?? lane.color, id: first });
					continued = true;
				}
			}
		}
		for (const [index, parent] of parents.entries()) {
			if (index === 0 && continued) continue;
			let color =
				index === 0 ? label : labelColor(commitsById.get(parent)?.references ?? [], colors);
			if (color === null) {
				turn = (turn + 1) % LANE_COLORS.length;
				color = LANE_COLORS[turn] ?? LANE_COLORS[0];
			}
			output.push({ color, id: parent });
		}
		lanes = output;
		const circle = scmGraphCircleColor({ id, input, output });
		const order = (badge: ScmGraphBadge<Reference>): number => {
			if (badge.id === current?.id) return 1;
			if (badge.id === remote?.id) return 2;
			if (badge.id === base?.id) return 3;
			return badge.color === null ? 99 : 4;
		};
		const badges = references.map((reference): ScmGraphBadge<Reference> => {
			const color = colors.get(reference.id);
			return { ...reference, color: color === null ? circle : (color ?? null) };
		});
		return {
			id,
			input,
			kind: id === current?.commit ? 'head' : 'commit',
			output,
			parents,
			references: badges.sort((one, other) => order(one) - order(other)),
		};
	});
	if (mergeBase === null || current?.commit === remote?.commit) return rows;
	if (incoming && remote !== null && remote.commit !== mergeBase) {
		addIncoming(rows, mergeBase);
	}
	if (outgoing && current !== null && current.commit !== mergeBase) {
		addOutgoing(rows, current.commit);
	}
	return rows;
}

/**
 * Adds the node of the incoming changes above the merge base, on the remote branch's lane to it. It
 * needs both the merge base and the last row with a lane to it loaded, and does not show when that
 * row already merged the incoming changes.
 */
function addIncoming<Reference extends { readonly id: string }>(
	rows: ScmGraphRow<Reference>[],
	mergeBase: string,
): void {
	const before = rows
		.map(({ output }) => output.some(({ id }) => id === mergeBase))
		.lastIndexOf(true);
	const after = rows.findIndex(({ id }) => id === mergeBase);
	const above = rows[before];
	const below = rows[after];
	if (above === undefined || below === undefined) return;
	if (above.parents.length === 2 && above.parents.includes(mergeBase)) return;
	const toNode = (lane: ScmGraphLane): ScmGraphLane =>
		lane.id === mergeBase && lane.color === 'remote' ? { ...lane, id: SCM_GRAPH_INCOMING } : lane;
	const output = above.output.map(toNode);
	rows[before] = { ...above, input: above.input.map(toNode), output };
	rows.splice(after, 0, {
		id: SCM_GRAPH_INCOMING,
		input: output,
		kind: 'incoming',
		output: below.input,
		parents: [mergeBase],
		references: [],
	});
}

/** Adds the node of the outgoing changes above the commit `HEAD` is on, with a lane down to it. */
function addOutgoing<Reference extends { readonly id: string }>(
	rows: ScmGraphRow<Reference>[],
	commit: string,
): void {
	const index = rows.findIndex(({ id, kind }) => kind === 'head' && id === commit);
	const head = rows[index];
	if (head === undefined) return;
	const toHead: ScmGraphLane = { color: 'current', id: commit };
	const output = [...head.input, toHead];
	rows.splice(
		index,
		1,
		{
			id: SCM_GRAPH_OUTGOING,
			input: head.input,
			kind: 'outgoing',
			output,
			parents: [commit],
			references: [],
		},
		{ ...head, input: output },
	);
}
