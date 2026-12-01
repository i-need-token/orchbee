import {
	defineAction,
	type ActionAvailability,
	type ActionDisposable,
	type ActionExecution,
	type ActionExecutionContext,
	type ActionInvocationSource,
	type ActionResult,
	type ActionScope,
	type ActionSignature,
	type TypedActionRuntime,
} from '@orchbee/actions';
import { sourceControlMessages, type MessageDescriptor } from '@orchbee/i18n';
import { z } from 'zod';

import { SCM_GIT_CATEGORY } from './scm-action-categories';
import { scmActionInput } from './scmActionInput';

/** What a command of the graph acts on. */
interface ScmGraphGitInput {
	readonly commit: string;
	/** The reference on the commit it acts on, by its full name, for the commands on one. */
	readonly reference?: string | undefined;
	readonly repository: string;
}

/**
 * The Git commands of a commit in the graph and their titles, named after the VS Code commands they
 * stand for: `checkout-detached` is `git.graph.checkoutDetached`.
 */
const SCM_GRAPH_GIT_TITLES = {
	checkout: sourceControlMessages.graphCheckout,
	'checkout-detached': sourceControlMessages.graphCheckoutDetached,
	'cherry-pick': sourceControlMessages.graphCherryPick,
	'create-branch': sourceControlMessages.branch,
	'create-tag': sourceControlMessages.createTag,
	'delete-branch': sourceControlMessages.graphDeleteBranch,
	'delete-tag': sourceControlMessages.graphDeleteTag,
} as const satisfies Record<string, MessageDescriptor>;

export type ScmGraphGitCommandKind = keyof typeof SCM_GRAPH_GIT_TITLES;

/** A Git command of the graph as its menu runs it. */
interface ScmGraphGitCommand extends ScmGraphGitInput {
	readonly kind: ScmGraphGitCommandKind;
}

/** Runs one Git command of the graph. */
export type ScmGraphGitRun = (
	context: ActionExecutionContext,
	input: ScmGraphGitInput,
) => Promise<ActionResult<void>>;

type ScmGraphGitActionId = `source-control.graph.${ScmGraphGitCommandKind}`;

/** Every Git command of the graph takes the same input. */
export type ScmGraphGitActionCatalog = {
	readonly [Id in ScmGraphGitActionId]: ActionSignature<ScmGraphGitInput>;
};

const GRAPH_GIT_INPUT = scmActionInput<ScmGraphGitInput>(
	'ScmGraphGitInput',
	'expected-source-control-graph-git-input',
	z.object({
		commit: z.string().regex(/^[0-9a-f]+$/u),
		reference: z.string().startsWith('refs/').optional(),
		repository: z.string().min(1),
	}),
);

const REPOSITORY_EXECUTION = {
	concurrency: 'reject-duplicate',
	concurrencyKey: ({ repository }: ScmGraphGitInput) => repository,
	mode: 'foreground',
} as const;

function actionId(kind: ScmGraphGitCommandKind): ScmGraphGitActionId {
	return `source-control.graph.${kind}`;
}

/** What the graph's menu runs on a commit. */
export interface ScmGraphGitCommands {
	/** Whether the command can run now, which its menu row shows. */
	availability(command: ScmGraphGitCommand): 'disabled' | 'enabled' | 'hidden';
	run(command: ScmGraphGitCommand, source: ActionInvocationSource): ActionExecution;
	title(kind: ScmGraphGitCommandKind): MessageDescriptor;
}

export function scmGraphGitCommands(
	typed: TypedActionRuntime<ScmGraphGitActionCatalog>,
	scope: ActionScope,
): ScmGraphGitCommands {
	return {
		availability: ({ kind, ...input }) => {
			const resolved = typed.resolveAction(actionId(kind), input, { scope, source: 'menu' });
			const resolvedKind = resolved?.availability.kind ?? 'hidden';
			return resolvedKind === 'enabled' || resolvedKind === 'hidden' ? resolvedKind : 'disabled';
		},
		run: ({ kind, ...input }, source) => typed.execute(actionId(kind), input, { scope, source }),
		title: (kind) => SCM_GRAPH_GIT_TITLES[kind],
	};
}

interface ScmGraphGitActionsOptions {
	/** Whether a repository's Git commands can run now. */
	readonly availability: (repository: string) => ActionAvailability;
	/** Runs a command while the session it runs on stays open. */
	readonly kept: (run: () => Promise<ActionResult<void>>) => Promise<ActionResult<void>>;
	readonly runs: Readonly<Record<ScmGraphGitCommandKind, ScmGraphGitRun>>;
}

/** Registers the Git commands of the graph's commits. */
export function registerScmGraphGitActions(
	typed: TypedActionRuntime<ScmGraphGitActionCatalog>,
	scope: ActionScope,
	{ availability, kept, runs }: ScmGraphGitActionsOptions,
): ActionDisposable {
	const registrations: ActionDisposable[] = [];
	let kind: ScmGraphGitCommandKind;
	for (kind in runs) {
		const run = runs[kind];
		registrations.push(
			typed.register(
				scope,
				defineAction({
					category: SCM_GIT_CATEGORY,
					execution: REPOSITORY_EXECUTION,
					getAvailability: (_context, { repository }) => availability(repository),
					getDiscoveryAvailability: () => ({ kind: 'hidden' }),
					handler: { execute: (context, input) => kept(() => run(context, input)) },
					// VS Code parity: the `git.graph` command of the same name, git.branch and git.createTag.
					id: actionId(kind),
					input: GRAPH_GIT_INPUT,
					title: SCM_GRAPH_GIT_TITLES[kind],
				}),
			),
		);
	}
	return {
		dispose: () => {
			for (const registration of registrations) registration.dispose();
		},
	};
}
