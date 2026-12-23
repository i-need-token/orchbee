import type { FileResult, GitGraph, GitPort } from '../../../file-session';
import { decodeServerGitGraph } from './decodeServerGitGraph';
import { FILES_OPERATIONS } from './files-contract';
import { joinServerGitGraph } from './joinServerGitGraph';
import { readServerTransfer } from './readServerTransfer';
import type { ServerFileChannel } from './ServerFileChannel';
import { fileFailure } from './server-file-exchange';

/** The largest graph this Client takes: a million commits by SHA-256 names are a third of it. */
const MAXIMUM_GRAPH_BYTES = 256 * 1024 * 1024;

/**
 * Reads the shape of a repository's history, which arrives as the content of a transfer. With an
 * earlier graph the backend sends only what differs from it while it remembers that one; the whole
 * graph is read after all when the two do not fit together.
 */
export async function readServerGitGraph(
	channel: ServerFileChannel,
	workspaceId: string,
	{ commits, previous, repository, revisions }: Parameters<GitPort['graph']>[0],
	signal: AbortSignal,
): Promise<FileResult<GitGraph | { readonly kind: 'unchanged' }>> {
	const read = async (
		state: string | undefined,
	): Promise<FileResult<ReturnType<typeof decodeServerGitGraph>>> => {
		const content = await readServerTransfer(
			channel,
			workspaceId,
			{ limit: MAXIMUM_GRAPH_BYTES, mode: 'bytes' },
			signal,
			(transfer) =>
				FILES_OPERATIONS['git.graph'].encode({
					commits,
					limit: MAXIMUM_GRAPH_BYTES,
					op: 'git.graph',
					repository,
					revisions: revisions === undefined ? undefined : [...revisions],
					state,
					transfer,
					workspaceId,
				}),
		);
		if (content.kind === 'error') return content;
		if (content.value.kind !== 'bytes') return { kind: 'ok', value: null };
		return { kind: 'ok', value: decodeServerGitGraph(content.value.bytes) };
	};

	if (previous !== undefined) {
		const answer = await read(previous.state);
		if (answer.kind === 'error') return answer;
		const { value } = answer;
		if (value === null) return fileFailure('failed');
		if (value.kind !== 'changes') return { kind: 'ok', value };
		const joined = joinServerGitGraph(previous, value);
		if (joined !== null) return { kind: 'ok', value: joined };
	}
	const answer = await read(undefined);
	if (answer.kind === 'error') return answer;
	// Without an earlier graph there is nothing to differ from.
	return answer.value?.kind === 'graph'
		? { kind: 'ok', value: answer.value }
		: fileFailure('failed');
}
