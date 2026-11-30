import type { GitLogCommit, GitPort } from '../../file-session';

/** The commits of one path of a repository, as `GitPort.log` takes it. */
interface ScmLogQuery {
	readonly follow: boolean;
	readonly path: string;
	readonly repository: string;
}

/** How far a log has been read: the commits read ahead, and where the rest starts; null at the end. */
export interface ScmLogPosition {
	readonly ahead: readonly GitLogCommit[];
	readonly cursor: string | null;
	readonly started: boolean;
}

export const SCM_LOG_START: ScmLogPosition = { ahead: [], cursor: null, started: false };

/** Where a log without commits stands. */
export const SCM_LOG_END: ScmLogPosition = { ahead: [], cursor: null, started: true };

/** The commits one request asks for at most. */
const MAXIMUM_REQUEST = 1000;

/** Reads a log on until at least `count` commits lie ahead, or it ends; throws where Git fails. */
export async function readScmLog(
	git: GitPort,
	query: ScmLogQuery,
	position: ScmLogPosition,
	count: number,
	signal: AbortSignal,
): Promise<ScmLogPosition> {
	let { cursor, started } = position;
	const ahead = [...position.ahead];
	while (ahead.length < count && (!started || cursor !== null)) {
		const page: Awaited<ReturnType<GitPort['log']>> = await git.log(
			{
				...query,
				cursor: cursor ?? undefined,
				limit: Math.min(count - ahead.length, MAXIMUM_REQUEST),
				statistics: true,
			},
			signal,
		);
		if (page.kind === 'error') throw new Error(page.error.code);
		ahead.push(...page.value.commits);
		({ cursor } = page.value);
		started = true;
	}
	return { ahead, cursor, started };
}
