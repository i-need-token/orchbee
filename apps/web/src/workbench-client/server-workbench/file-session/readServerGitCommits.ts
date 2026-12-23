import {
	type FileResult,
	type GitCommitSummary,
	type GitPort,
	filePathBatches,
} from '../../../file-session';
import { FILES_OPERATIONS } from './files-contract';
import type { ServerFileChannel } from './ServerFileChannel';

/** The names one `git.commits` takes, by the backend's bound; long names fill its record sooner. */
const NAMES_PER_REQUEST = 256;

/**
 * Reads what rows say of commits, in the order asked: as many requests as the names need, run
 * together as the connection has room. A full reply settles only the first of its request's names, so
 * the rest are asked for again.
 */
export async function readServerGitCommits(
	channel: ServerFileChannel,
	workspaceId: string,
	{ commits, repository, statistics }: Parameters<GitPort['commits']>[0],
	signal: AbortSignal,
): Promise<FileResult<readonly GitCommitSummary[]>> {
	const operation = FILES_OPERATIONS['git.commits'];
	const read = async (
		names: readonly string[],
	): Promise<FileResult<readonly GitCommitSummary[]>> => {
		const summaries: GitCommitSummary[] = [];
		let rest = names;
		while (rest.length > 0) {
			const reply = await channel.request(
				operation.encode({
					commits: [...rest],
					op: 'git.commits',
					repository,
					statistics,
					workspaceId,
				}),
				(record) => operation.decode(record),
				{ signal },
			);
			if (reply.kind === 'error') return reply;
			summaries.push(...reply.value.commits);
			rest = rest.slice(reply.value.taken);
		}
		return { kind: 'ok', value: summaries };
	};
	const batches = filePathBatches(commits, { beside: [repository], most: NAMES_PER_REQUEST });
	const summaries: GitCommitSummary[] = [];
	for (const result of await Promise.all(batches.map(read))) {
		if (result.kind === 'error') return result;
		summaries.push(...result.value);
	}
	return { kind: 'ok', value: summaries };
}
