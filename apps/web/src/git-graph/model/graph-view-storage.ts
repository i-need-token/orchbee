import { z } from 'zod';

import { FILE_RECORD_WORKSPACE_SHAPE, type FileRecordStorage } from '../../file-session';
import { DEFAULT_GRAPH_PANES, type GraphPanes } from './graph-panes';
import { DEFAULT_GRAPH_VIEW_OPTIONS, type GraphViewOptions } from './graph-view-options';

const GRAPH_VIEW_STORAGE_KEY = 'orchbee:git-graph:view:v1';
/** The repositories the record keeps, most recently changed first. */
const MAXIMUM_STORED_REPOSITORIES = 100;
/** The branches picked out of a repository's graph, or left out of it. */
const MAXIMUM_STORED_REFERENCES = 200;
/** No window is this large; a larger stored size is not one the person dragged. */
const MAXIMUM_PANE_SIZE = 10_000;

const ReferencesSchema = z.array(z.string().min(1)).max(MAXIMUM_STORED_REFERENCES);
const PaneSizeSchema = z.number().int().min(0).max(MAXIMUM_PANE_SIZE);

const StoredGraphViewSchema = z.strictObject({
	panes: z.strictObject({
		branches: z.boolean().nullable(),
		branchesWidth: PaneSizeSchema,
		detailsHeight: PaneSizeSchema,
		detailsPlace: z.enum(['below', 'beside']),
		detailsWidth: PaneSizeSchema,
		files: z.enum(['list', 'tree']),
		messageHeight: PaneSizeSchema.nullable(),
		messageWidth: PaneSizeSchema.nullable(),
	}),
	repositories: z
		.array(
			z.strictObject({
				machine: FILE_RECORD_WORKSPACE_SHAPE.machine,
				options: z.strictObject({
					branchOrder: z.enum(['latest', 'name']),
					foldMerges: z.boolean(),
					hidden: ReferencesSchema,
					order: z.enum(['date', 'topological']),
					ownCommits: z.boolean(),
					remotes: z.boolean(),
					scope: z.discriminatedUnion('kind', [
						z.strictObject({ kind: z.literal('all') }),
						z.strictObject({ kind: z.literal('current') }),
						z.strictObject({ kind: z.literal('refs'), refs: ReferencesSchema.min(1) }),
					]),
					stashes: z.boolean(),
					tags: z.boolean(),
					worktrees: z.boolean(),
				}),
				repository: z.string().min(1),
			}),
		)
		.max(MAXIMUM_STORED_REPOSITORIES),
});

type StoredGraphView = z.output<typeof StoredGraphViewSchema>;

/** Where a device keeps how graphs are shown. */
export type GraphViewStorage = Pick<FileRecordStorage, 'getItem' | 'setItem'>;

/** A repository, by its top folder on the machine that has it, as the Server names that one. */
interface GraphViewPlace {
	readonly machine: string;
	readonly repository: string;
}

/** The record before anything changed. */
const NOTHING_STORED: StoredGraphView = { panes: { ...DEFAULT_GRAPH_PANES }, repositories: [] };

function readStored(storage: GraphViewStorage | undefined): StoredGraphView {
	try {
		const serializedValue = storage?.getItem(GRAPH_VIEW_STORAGE_KEY) ?? null;
		if (serializedValue === null) return NOTHING_STORED;
		const result = StoredGraphViewSchema.safeParse(JSON.parse(serializedValue));
		return result.success ? result.data : NOTHING_STORED;
	} catch {
		return NOTHING_STORED;
	}
}

function writeStored(storage: GraphViewStorage | undefined, value: StoredGraphView): void {
	const result = StoredGraphViewSchema.safeParse(value);
	if (storage === undefined || !result.success) return;
	try {
		storage.setItem(GRAPH_VIEW_STORAGE_KEY, JSON.stringify(result.data));
	} catch {
		// Device-local view memory is best effort and must not block the interface.
	}
}

/** How a repository's graph was shown last, or how a new one is. */
export function readGraphOptions(
	storage: GraphViewStorage | undefined,
	{ machine, repository }: GraphViewPlace,
): GraphViewOptions {
	const stored = readStored(storage).repositories.find(
		(each) => each.machine === machine && each.repository === repository,
	);
	return stored?.options ?? DEFAULT_GRAPH_VIEW_OPTIONS;
}

/** Keeps how a repository's graph is shown, dropping the least recently changed past the bound. */
export function writeGraphOptions(
	storage: GraphViewStorage | undefined,
	{ machine, repository }: GraphViewPlace,
	{ hidden, scope, ...options }: GraphViewOptions,
): void {
	const stored = readStored(storage);
	const changed = {
		machine,
		options: {
			...options,
			hidden: hidden.slice(0, MAXIMUM_STORED_REFERENCES),
			scope:
				scope.kind === 'refs'
					? { kind: scope.kind, refs: scope.refs.slice(0, MAXIMUM_STORED_REFERENCES) }
					: scope,
		},
		repository,
	};
	const others = stored.repositories.filter(
		(each) => each.machine !== machine || each.repository !== repository,
	);
	writeStored(storage, {
		...stored,
		repositories: [changed, ...others].slice(0, MAXIMUM_STORED_REPOSITORIES),
	});
}

/** How the parts of a graph shared its room last, whichever repository it showed. */
export function readGraphPanes(storage: GraphViewStorage | undefined): GraphPanes {
	return readStored(storage).panes;
}

/** Keeps what one graph changed, beside what the others that are open did. */
export function writeGraphPanes(
	storage: GraphViewStorage | undefined,
	change: Partial<GraphPanes>,
): void {
	const stored = readStored(storage);
	writeStored(storage, { ...stored, panes: { ...stored.panes, ...change } });
}
