import type { WorkbenchRepository, WorkbenchRepositorySurvey } from '../../workbench';
import {
	parseWorkbenchRequest,
	WORKBENCH_PROTOCOL_VERSION,
	type WorkbenchResponse,
} from '@orchbee/workbench-client-protocol';

import { createWorkbenchRequestId } from './createWorkbenchRequestId';
import type { ServerWorkbenchSession } from './ServerWorkbenchSession';

type RepositoriesSession = Pick<ServerWorkbenchSession, 'ask' | 'snapshot'>;
type FoundRepositories = Extract<
	Extract<WorkbenchResponse, { readonly kind: 'workbench.repositories.result' }>['outcome'],
	{ readonly kind: 'found' }
>;

/** Where to look: where a Workspace stands and the others of its Project do, or in one folder. */
export type ServerRepositoriesScope =
	| { readonly kind: 'directory'; readonly path: string }
	| { readonly kind: 'workspace'; readonly workspaceId: string };

interface ReadServerRepositoriesOptions {
	/** Only the branches whose name holds this text; without it the newest. */
	readonly branchesLike?: string | undefined;
	readonly milliseconds: number;
	readonly scope: ServerRepositoriesScope;
	/** Where the person stands. */
	readonly source: string;
}

function repository(found: FoundRepositories['repositories'][number]): WorkbenchRepository {
	return {
		base: found.base,
		branches: found.branches,
		checkouts: found.checkouts,
		commonDirectory: found.commonDirectory,
		directory: found.checkout ?? found.root,
		moreBranches: found.moreBranches,
		name: found.name,
		root: found.root,
		stoodIn: found.checkout !== undefined,
	};
}

/**
 * The repositories in reach, from a Session whose handshake answer lists `worktree-sets`; null where
 * it cannot say, as for a Workspace on another machine than this computer.
 */
export async function readServerRepositories(
	session: RepositoriesSession,
	{ branchesLike, milliseconds, scope, source }: ReadServerRepositoriesOptions,
): Promise<WorkbenchRepositorySurvey | null> {
	const requestId = createWorkbenchRequestId();
	let request: Parameters<RepositoriesSession['ask']>[0];
	try {
		// A folder or a text that a person names may be none the protocol admits.
		request = parseWorkbenchRequest({
			kind: 'workbench.repositories',
			protocolVersion: WORKBENCH_PROTOCOL_VERSION,
			requestId,
			sessionId: session.snapshot.sessionId,
			scope,
			...(branchesLike === undefined ? {} : { branchesLike }),
			trustRepository: false,
		});
	} catch {
		return null;
	}
	const answer = await session.ask(request, milliseconds);
	if (
		answer.kind !== 'answered' ||
		answer.response.kind !== 'workbench.repositories.result' ||
		answer.response.requestId !== requestId ||
		answer.response.outcome.kind !== 'found'
	) {
		return null;
	}
	const { groupName, repositories } = answer.response.outcome;
	return {
		groupName: groupName ?? null,
		repositories: repositories.map(repository),
		source,
		together: true,
	};
}

/**
 * What a person finds who stands in `here`, a place in the Workspace that `around` was read for: the
 * repositories there, then the others in the Workspace's reach, in which they do not stand.
 */
export function repositoriesFrom(
	here: WorkbenchRepositorySurvey,
	around: WorkbenchRepositorySurvey | null,
): WorkbenchRepositorySurvey {
	if (around === null) return here;
	const known = new Set(here.repositories.map(({ commonDirectory }) => commonDirectory));
	return {
		// The Session names a shared folder after the Workspace's Project, wherever one stands in it.
		groupName: around.groupName ?? here.groupName,
		repositories: [
			...here.repositories,
			...around.repositories
				.filter(({ commonDirectory }) => !known.has(commonDirectory))
				.map((other) => ({ ...other, stoodIn: false })),
		],
		source: here.source,
		together: true,
	};
}
