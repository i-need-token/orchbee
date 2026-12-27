import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionResult,
	type ActionScope,
	type ActionSignature,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { gitGraphOperationsMessages } from '@orchbee/i18n';
import { z } from 'zod';

import { scmActionInput } from '../../../source-control';
import { GRAPH_ACT_LOOKS } from '../constants/graph-act-looks';
import type { GraphActKind, GraphActRuns, GraphActTarget } from '../types/graph-act';

/** What every act takes: the repository, and what in it the act is done to. */
interface GraphActInput {
	readonly repository: string;
	readonly target: GraphActTarget;
}

type GraphActId = `git-graph.${string}`;

/** Every act takes the same input, so one signature stands for all of them. */
export interface GraphActCatalog {
	readonly [id: GraphActId]: ActionSignature<GraphActInput>;
}

export function graphActId(act: GraphActKind): GraphActId {
	return `git-graph.${act}`;
}

const COMMIT = z.string().regex(/^(?:[0-9a-f]{40}|[0-9a-f]{64})$/u);
const AT_COMMIT = z.object({ commit: COMMIT, kind: z.literal('commit') });
const AT_REFERENCE = z.object({
	kind: z.literal('reference'),
	name: z.string().startsWith('refs/'),
});
const ACT_INPUT = z.object({
	repository: z.string().min(1),
	target: z.discriminatedUnion('kind', [
		z.object({ kind: z.literal('branches') }),
		z.object({ change: z.number().int(), kind: z.literal('change') }),
		AT_COMMIT,
		z.object({ commits: z.array(COMMIT).min(1), kind: z.literal('commits') }),
		z.object({
			branch: z.string().startsWith('refs/heads/'),
			kind: z.literal('move'),
			onto: z.discriminatedUnion('kind', [AT_COMMIT, AT_REFERENCE]),
		}),
		AT_REFERENCE,
		z.object({ kind: z.literal('repository') }),
		z.object({
			kind: z.literal('send'),
			remote: z.string().min(1),
			tag: z.string().startsWith('refs/tags/'),
		}),
		z.object({ commit: COMMIT, kind: z.literal('stash') }),
		z.object({ kind: z.literal('uncommitted') }),
		z.object({ kind: z.literal('worktree'), path: z.string().min(1) }),
	]),
});

const INPUT = scmActionInput<GraphActInput>(
	'GraphActInput',
	'expected-git-graph-act-input',
	ACT_INPUT,
);

const EXECUTION = {
	concurrency: 'reject-duplicate',
	concurrencyKey: ({ repository }: GraphActInput) => repository,
	mode: 'foreground',
} as const;

interface GraphActsOptions {
	readonly availability: (act: GraphActKind, input: GraphActInput) => ActionAvailability;
	/** Runs an act while the session it runs in stays open. */
	readonly kept: (run: () => Promise<ActionResult<void>>) => Promise<ActionResult<void>>;
	readonly runs: GraphActRuns;
}

/** Registers every act of a graph as the Action that its menus, buttons and cards run. */
export function registerGraphActs(
	typed: TypedActionRuntime<GraphActCatalog>,
	scope: ActionScope,
	{ availability, kept, runs }: GraphActsOptions,
): ActionDisposable {
	// A function of its own: the build's minifier drops the copy that a closure made in the loop keeps
	// of `act`, and every act would then ask for the last one.
	const register = (kind: GraphActKind): ActionDisposable => {
		const run = runs[kind];
		return typed.register(
			scope,
			defineAction({
				category: { id: 'git-graph', title: gitGraphOperationsMessages.category },
				execution: EXECUTION,
				getAvailability: (_context, input: GraphActInput) => availability(kind, input),
				// What it is done to comes from the graph alone.
				getDiscoveryAvailability: () => ({ kind: 'hidden' }),
				handler: { execute: (context, { target }) => kept(() => run(context, target)) },
				id: graphActId(kind),
				input: INPUT,
				title: GRAPH_ACT_LOOKS[kind].title,
			}),
		);
	};
	const registrations: ActionDisposable[] = [];
	let act: GraphActKind;
	for (act in runs) registrations.push(register(act));
	return {
		dispose: () => {
			for (const registration of registrations) registration.dispose();
		},
	};
}
