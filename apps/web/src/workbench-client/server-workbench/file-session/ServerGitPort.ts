import {
	type FileContent,
	type FileReadOptions,
	type FileResult,
	type GitComparedChange,
	type GitMutation,
	type GitMutationOutput,
	type GitPort,
	type GitPromptAnswer,
	type GitRelayEvent,
	type GitRemoteTag,
	type GitRequestOutcome,
	type GitSummaryEvent,
	filePathBatches,
} from '../../../file-session';
import { FILES_OPERATIONS, type FilesReply } from './files-contract';
import type { ServerFileChannel, ServerFileServiceFollower } from './ServerFileChannel';
import { ServerGitRelayStream } from './ServerGitRelayStream';
import { ServerGitSummaryStream } from './ServerGitSummaryStream';
import { readServerGitCommits } from './readServerGitCommits';
import { readServerGitGraph } from './readServerGitGraph';
import { readServerTransfer } from './readServerTransfer';
import { serverGitGraphChange } from './serverGitGraphChange';
import { serverGitHistoryChange } from './serverGitHistoryChange';
import { onServerLane, putServerData } from './server-file-upload';
import { CANCELLED, fileFailure, untilAborted } from './server-file-exchange';

type GitRun<Value> = Promise<FileResult<Value>>;
type PathsMutation = Extract<
	GitMutation,
	{ readonly op: 'clean' | 'discard' | 'stage' | 'unstage' }
>;

/**
 * How long a change's Result may take once sent. Changes to one repository run one at a time, so a
 * change may wait behind a push or a commit whose message editor stays open for hours.
 */
const MUTATION_DEADLINE_MILLISECONDS = 9 * 60 * 60 * 1000;
/** Longer than the backend lets one search of a history take. */
const SEARCH_DEADLINE_MILLISECONDS = 11 * 60 * 1000;
/** The paths one `git.check-ignore` takes, by the backend's bound. */
const PATHS_PER_CHECK_IGNORE = 1000;
const REQUEST_ID = /^[0-9a-f]{32}$/;
const utf8 = new TextEncoder();

/**
 * The request ID of one request of a change that needs several, as many paths do: the first keeps
 * the change's ID and the others derive theirs from it, so running the change again with the same
 * ID repeats only the requests whose outcome the backend does not hold.
 */
function batchRequestId(requestId: string, index: number): string {
	if (index === 0) return requestId;
	return (BigInt(`0x${requestId}`) ^ BigInt(index)).toString(16).padStart(32, '0');
}

/**
 * One Workspace's Source Control over a Server connection: its summary and relay streams, its reads,
 * and its changes. A change runs on a lane of its own, so a caller that gives it up closes the lane
 * and the Server stops the Git process; reads settle `cancelled` at once and their Results are
 * dropped. Focus is told only when it changes, and told again once a restarted service answers.
 */
export class ServerGitPort implements GitPort, ServerFileServiceFollower {
	readonly #abort = new AbortController();
	readonly #channel: ServerFileChannel;
	#closed = false;
	/** What the backend was last told of focus; null before the first call. */
	#focused: boolean | null = null;
	readonly #relay: ServerGitRelayStream;
	readonly #settled: <Value>(result: FileResult<Value>) => FileResult<Value>;
	readonly #summary: ServerGitSummaryStream;
	readonly #unfollow: () => void;
	readonly #workspaceId: string;

	/** `settled` says what a read's answer comes to in the session, as once its terminal closed. */
	constructor(
		channel: ServerFileChannel,
		workspaceId: string,
		settled: <Value>(result: FileResult<Value>) => FileResult<Value> = (result) => result,
	) {
		this.#channel = channel;
		this.#settled = settled;
		this.#workspaceId = workspaceId;
		this.#summary = new ServerGitSummaryStream(channel, workspaceId);
		this.#relay = new ServerGitRelayStream(channel, workspaceId);
		this.#unfollow = channel.follow(this);
	}

	subscribe(listener: (event: GitSummaryEvent) => void): () => void {
		return this.#summary.subscribe(listener);
	}

	subscribeRelay(listener: (event: GitRelayEvent) => void): () => void {
		return this.#relay.subscribe(listener);
	}

	focus(focused: boolean): void {
		if (this.#closed || this.#focused === focused) return;
		this.#focused = focused;
		this.#tellFocus(focused);
	}

	statusPage(
		request: Parameters<GitPort['statusPage']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['statusPage']> {
		const operation = FILES_OPERATIONS['git.status-page'];
		return this.#read(
			signal,
			operation.encode({
				cursor: request.cursor,
				op: 'git.status-page',
				repository: request.repository,
				revision: String(request.revision),
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	show(
		request: FileReadOptions & {
			readonly path: string;
			readonly ref: string;
			readonly repository: string;
		},
		signal: AbortSignal,
	): GitRun<FileContent> {
		return this.#run(signal, (combined) =>
			readServerTransfer(this.#channel, this.#workspaceId, request, combined, (transfer) =>
				FILES_OPERATIONS['git.show'].encode({
					encoding: request.encoding,
					limit: request.limit,
					mode: request.mode,
					op: 'git.show',
					path: request.path,
					ref: request.ref,
					repository: request.repository,
					transfer,
					workspaceId: this.#workspaceId,
				}),
			),
		);
	}

	blame(
		request: Parameters<GitPort['blame']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['blame']> {
		const operation = FILES_OPERATIONS['git.blame'];
		return this.#read(
			signal,
			operation.encode({
				commit: request.commit,
				cursor: request.cursor,
				op: 'git.blame',
				path: request.path,
				repository: request.repository,
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	changes(
		request: Parameters<GitPort['changes']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['changes']> {
		const operation = FILES_OPERATIONS['git.changes'];
		return this.#read(
			signal,
			operation.encode({
				cursor: request.cursor,
				from: request.from ?? undefined,
				op: 'git.changes',
				repository: request.repository,
				to: request.to,
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	lineCounts(
		request: Parameters<GitPort['lineCounts']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['lineCounts']> {
		const operation = FILES_OPERATIONS['git.line-counts'];
		return this.#read(
			signal,
			operation.encode({
				op: 'git.line-counts',
				repository: request.repository,
				staged: request.staged,
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	log(request: Parameters<GitPort['log']>[0], signal: AbortSignal): ReturnType<GitPort['log']> {
		const operation = FILES_OPERATIONS['git.log'];
		return this.#read(
			signal,
			operation.encode({
				all: request.all,
				cursor: request.cursor,
				follow: request.follow,
				limit: request.limit,
				op: 'git.log',
				path: request.path,
				repository: request.repository,
				revisions: request.revisions === undefined ? undefined : [...request.revisions],
				statistics: request.statistics,
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	mergeBase(
		request: Parameters<GitPort['mergeBase']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['mergeBase']> {
		const operation = FILES_OPERATIONS['git.merge-base'];
		return this.#read(
			signal,
			operation.encode({
				first: request.first,
				op: 'git.merge-base',
				repository: request.repository,
				second: request.second,
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	stashes(
		request: Parameters<GitPort['stashes']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['stashes']> {
		const operation = FILES_OPERATIONS['git.stashes'];
		return this.#read(
			signal,
			operation.encode({
				cursor: request.cursor,
				op: 'git.stashes',
				repository: request.repository,
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	graph(
		request: Parameters<GitPort['graph']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['graph']> {
		return this.#run(signal, (combined) =>
			readServerGitGraph(this.#channel, this.#workspaceId, request, combined),
		);
	}

	commits(
		request: Parameters<GitPort['commits']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['commits']> {
		return this.#run(signal, (combined) =>
			readServerGitCommits(this.#channel, this.#workspaceId, request, combined),
		);
	}

	commitDetails(
		request: Parameters<GitPort['commitDetails']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['commitDetails']> {
		const operation = FILES_OPERATIONS['git.commit-details'];
		return this.#read(
			signal,
			operation.encode({
				commit: request.commit,
				op: 'git.commit-details',
				repository: request.repository,
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	tagDetails(
		request: Parameters<GitPort['tagDetails']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['tagDetails']> {
		const operation = FILES_OPERATIONS['git.tag-details'];
		return this.#read(
			signal,
			operation.encode({
				name: request.name,
				op: 'git.tag-details',
				repository: request.repository,
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	compare(
		request: Parameters<GitPort['compare']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['compare']> {
		const operation = FILES_OPERATIONS['git.compare'];
		return this.#run(signal, async (combined) => {
			const changes: GitComparedChange[] = [];
			let cursor: string | undefined;
			for (;;) {
				const page = await this.#channel.request(
					operation.encode({
						cursor,
						from: request.from ?? undefined,
						op: 'git.compare',
						repository: request.repository,
						to: request.to ?? undefined,
						workspaceId: this.#workspaceId,
					}),
					(record) => operation.decode(record),
					{ signal: combined },
				);
				if (page.kind === 'error') return page;
				changes.push(...page.value.changes);
				if (page.value.cursor === null) return { kind: 'ok', value: changes };
				cursor = page.value.cursor;
			}
		});
	}

	findCommits(
		request: Parameters<GitPort['findCommits']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['findCommits']> {
		const operation = FILES_OPERATIONS['git.find-commits'];
		const record = operation.encode({
			author: request.author,
			caseSensitive: request.caseSensitive,
			cursor: request.cursor,
			limit: request.limit,
			op: 'git.find-commits',
			path: request.path,
			quick: request.quick,
			regex: request.regex,
			repository: request.repository,
			since: request.sinceMs,
			text: request.text,
			until: request.untilMs,
			workspaceId: this.#workspaceId,
		});
		// Git may search for minutes, which it must not go on with once something else is typed.
		return this.#run(signal, (combined) =>
			onServerLane(this.#channel, combined, (laneId) =>
				this.#channel.request(record, (answer) => operation.decode(answer), {
					laneId,
					signal: combined,
					timeoutMilliseconds: SEARCH_DEADLINE_MILLISECONDS,
				}),
			),
		);
	}

	previewMerge(
		request: Parameters<GitPort['previewMerge']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['previewMerge']> {
		const operation = FILES_OPERATIONS['git.preview-merge'];
		return this.#read(
			signal,
			operation.encode({
				base: request.base,
				op: 'git.preview-merge',
				ours: request.ours,
				repository: request.repository,
				theirs: request.theirs,
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	reflog(
		request: Parameters<GitPort['reflog']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['reflog']> {
		const operation = FILES_OPERATIONS['git.reflog'];
		return this.#read(
			signal,
			operation.encode({
				limit: request.limit,
				op: 'git.reflog',
				reference: request.reference,
				repository: request.repository,
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	worktrees(
		request: Parameters<GitPort['worktrees']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['worktrees']> {
		const operation = FILES_OPERATIONS['git.worktrees'];
		return this.#read(
			signal,
			operation.encode({
				changes: request.changes,
				op: 'git.worktrees',
				repository: request.repository,
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	checkIgnore(
		request: { readonly paths: readonly string[]; readonly repository: string },
		signal: AbortSignal,
	): GitRun<readonly string[]> {
		return this.#run(signal, async (combined) => {
			const results = await Promise.all(
				filePathBatches(request.paths, { most: PATHS_PER_CHECK_IGNORE }).map((paths) =>
					this.#channel.request(
						FILES_OPERATIONS['git.check-ignore'].encode({
							op: 'git.check-ignore',
							paths: [...paths],
							repository: request.repository,
							workspaceId: this.#workspaceId,
						}),
						(record) => FILES_OPERATIONS['git.check-ignore'].decode(record),
						{ signal: combined },
					),
				),
			);
			const ignored: string[] = [];
			for (const result of results) {
				if (result.kind === 'error') return result;
				ignored.push(...result.value);
			}
			return { kind: 'ok', value: ignored };
		});
	}

	refs(request: Parameters<GitPort['refs']>[0], signal: AbortSignal): ReturnType<GitPort['refs']> {
		const operation = FILES_OPERATIONS['git.refs'];
		return this.#read(
			signal,
			operation.encode({
				cursor: request.cursor,
				details: request.details,
				op: 'git.refs',
				repository: request.repository,
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	remoteTags(
		request: Parameters<GitPort['remoteTags']>[0],
		signal: AbortSignal,
	): ReturnType<GitPort['remoteTags']> {
		const operation = FILES_OPERATIONS['git.remote-tags'];
		// The remote may take its time and ask for credentials, so it has a lane of its own.
		return this.#run(signal, (combined) =>
			onServerLane(this.#channel, combined, async (laneId) => {
				const tags: GitRemoteTag[] = [];
				let cursor: string | undefined;
				for (;;) {
					const page = await this.#channel.request(
						operation.encode({
							cursor,
							op: 'git.remote-tags',
							remote: request.remote,
							repository: request.repository,
							requestId: request.requestId,
							workspaceId: this.#workspaceId,
						}),
						(record) => operation.decode(record),
						{ laneId, signal: combined, timeoutMilliseconds: MUTATION_DEADLINE_MILLISECONDS },
					);
					if (page.kind === 'error') return page;
					tags.push(...page.value.tags);
					if (page.value.cursor === null) return { kind: 'ok', value: tags };
					cursor = page.value.cursor;
				}
			}),
		);
	}

	refresh(repository: string, signal: AbortSignal): ReturnType<GitPort['refresh']> {
		const operation = FILES_OPERATIONS['git.refresh'];
		return this.#read(
			signal,
			operation.encode({ op: 'git.refresh', repository, workspaceId: this.#workspaceId }),
			(record) => operation.decode(record),
		);
	}

	checkRebased(repository: string, signal: AbortSignal): ReturnType<GitPort['checkRebased']> {
		const operation = FILES_OPERATIONS['git.check-rebased'];
		return this.#read(
			signal,
			operation.encode({ op: 'git.check-rebased', repository, workspaceId: this.#workspaceId }),
			(record) => operation.decode(record),
		);
	}

	userConfig(repository: string, signal: AbortSignal): ReturnType<GitPort['userConfig']> {
		const operation = FILES_OPERATIONS['git.user-config'];
		return this.#read(
			signal,
			operation.encode({ op: 'git.user-config', repository, workspaceId: this.#workspaceId }),
			(record) => operation.decode(record),
		);
	}

	commitTemplate(repository: string, signal: AbortSignal): ReturnType<GitPort['commitTemplate']> {
		const operation = FILES_OPERATIONS['git.commit-template'];
		return this.#read(
			signal,
			operation.encode({ op: 'git.commit-template', repository, workspaceId: this.#workspaceId }),
			(record) => operation.decode(record),
		);
	}

	output(cursor: string | null, signal: AbortSignal): ReturnType<GitPort['output']> {
		const operation = FILES_OPERATIONS['git.output'];
		return this.#read(
			signal,
			operation.encode({
				cursor: cursor ?? undefined,
				op: 'git.output',
				workspaceId: this.#workspaceId,
			}),
			(record) => operation.decode(record),
		);
	}

	outcome(requestId: string, signal: AbortSignal): GitRun<GitRequestOutcome> {
		const operation = FILES_OPERATIONS['request.outcome'];
		return this.#read(
			signal,
			operation.encode({ op: 'request.outcome', requestId, workspaceId: this.#workspaceId }),
			(record) => operation.decode(record),
		);
	}

	answer(promptId: string, answer: GitPromptAnswer, signal: AbortSignal): GitRun<null> {
		const operation = FILES_OPERATIONS['relay.answer'];
		const fields = {
			op: 'relay.answer',
			prompt: promptId,
			workspaceId: this.#workspaceId,
		} as const;
		return this.#read(
			signal,
			operation.encode(
				answer.kind === 'value'
					? { ...fields, value: answer.value }
					: { ...fields, cancelled: true },
			),
			(record) => operation.decode(record),
		);
	}

	/**
	 * Runs a change on a lane of its own. A change of more paths than one request carries runs as
	 * several requests in order, stopping at the first failure; each derives its ID from `requestId`.
	 */
	run(requestId: string, mutation: GitMutation, signal: AbortSignal): GitRun<GitMutationOutput> {
		if (!REQUEST_ID.test(requestId)) return Promise.resolve(fileFailure('invalid-request'));
		return this.#run(signal, (combined) =>
			onServerLane(this.#channel, combined, (laneId) =>
				this.#mutate(laneId, requestId, mutation, combined),
			),
		);
	}

	close(): void {
		if (this.#closed) return;
		this.#closed = true;
		this.#abort.abort();
		this.#unfollow();
		this.#summary.close();
		this.#relay.close();
		// The backend keeps a connection's focus until it hears otherwise.
		if (this.#focused === true) this.#tellFocus(false);
	}

	ended(): void {
		this.#summary.end();
		this.#relay.end();
	}

	lost(): void {
		// A restarted service no longer knows the focus; `served` tells it again.
	}

	served(regained: boolean): void {
		this.#summary.served();
		this.#relay.served();
		if (regained && this.#focused !== null && !this.#closed) this.#tellFocus(this.#focused);
	}

	/**
	 * The Workspace's files moved to another machine: the streams follow them there, closing the
	 * prompts of the machine it left, and that machine's service hears the focus.
	 */
	moved(): void {
		if (this.#closed) return;
		this.#summary.restart();
		this.#relay.restart();
		if (this.#focused !== null) this.#tellFocus(this.#focused);
	}

	/** The Workspace's machine connected again, so the streams it lost open again at once. */
	retry(): void {
		if (this.#closed) return;
		this.#summary.retry();
		this.#relay.retry();
	}

	#tellFocus(focused: boolean): void {
		void this.#channel.request(
			FILES_OPERATIONS['client.focus'].encode({
				focused,
				op: 'client.focus',
				workspaceId: this.#workspaceId,
			}),
			(record) => FILES_OPERATIONS['client.focus'].decode(record),
		);
	}

	/** Runs a request under the caller's signal and the port's, settling `cancelled` on either. */
	#run<Value>(
		signal: AbortSignal,
		request: (combined: AbortSignal) => GitRun<Value>,
	): GitRun<Value> {
		if (this.#closed) return Promise.resolve(CANCELLED);
		const combined = AbortSignal.any([signal, this.#abort.signal]);
		return untilAborted(request(combined), combined).then((result) => this.#settled(result));
	}

	#read<Value>(
		signal: AbortSignal,
		record: Uint8Array | null,
		decode: (result: Uint8Array) => FilesReply<Value> | null,
	): GitRun<Value> {
		return this.#run(signal, (combined) =>
			this.#channel.request(record, decode, { signal: combined }),
		);
	}

	#mutate(
		laneId: bigint,
		requestId: string,
		mutation: GitMutation,
		signal: AbortSignal,
	): GitRun<GitMutationOutput> {
		const send = (record: Uint8Array | null, decode: MutationDecode): GitRun<GitMutationOutput> =>
			this.#channel.request(record, decode, {
				laneId,
				signal,
				timeoutMilliseconds: MUTATION_DEADLINE_MILLISECONDS,
			});
		const workspaceId = this.#workspaceId;
		switch (mutation.op) {
			case 'clean': {
				const { mode, repository } = mutation;
				const operation = FILES_OPERATIONS['git.clean'];
				return this.#mutatePaths(requestId, mutation, (id, paths) =>
					send(
						operation.encode({
							mode,
							op: 'git.clean',
							paths,
							repository,
							requestId: id,
							workspaceId,
						}),
						(record) => operation.decode(record),
					),
				);
			}
			case 'discard': {
				const { repository } = mutation;
				const operation = FILES_OPERATIONS['git.discard'];
				return this.#mutatePaths(requestId, mutation, (id, paths) =>
					send(
						operation.encode({ op: 'git.discard', paths, repository, requestId: id, workspaceId }),
						(record) => operation.decode(record),
					),
				);
			}
			case 'stage': {
				const { repository } = mutation;
				const operation = FILES_OPERATIONS['git.stage'];
				return this.#mutatePaths(requestId, mutation, (id, paths) =>
					send(
						operation.encode({ op: 'git.stage', paths, repository, requestId: id, workspaceId }),
						(record) => operation.decode(record),
					),
				);
			}
			case 'unstage': {
				const { repository } = mutation;
				const operation = FILES_OPERATIONS['git.unstage'];
				return this.#mutatePaths(requestId, mutation, (id, paths) =>
					send(
						operation.encode({ op: 'git.unstage', paths, repository, requestId: id, workspaceId }),
						(record) => operation.decode(record),
					),
				);
			}
			case 'stage-content':
				return this.#stageContent(laneId, requestId, mutation, signal);
			case 'commit': {
				const operation = FILES_OPERATIONS['git.commit'];
				const request = {
					all: mutation.all,
					allowEmpty: mutation.allowEmpty,
					amend: mutation.amend,
					noVerify: mutation.noVerify,
					op: 'git.commit',
					repository: mutation.repository,
					requestId,
					signoff: mutation.signoff,
					workspaceId,
				} as const;
				return send(
					operation.encode(
						mutation.message.kind === 'editor'
							? { ...request, editor: true }
							: { ...request, message: mutation.message.text },
					),
					(record) => operation.decode(record),
				);
			}
			case 'fetch': {
				const operation = FILES_OPERATIONS['git.fetch'];
				const request = {
					background: mutation.background,
					op: 'git.fetch',
					prune: mutation.prune,
					repository: mutation.repository,
					requestId,
					workspaceId,
				} as const;
				const { remote } = mutation;
				return send(
					operation.encode(
						remote.kind === 'named'
							? { ...request, remote: remote.name }
							: { ...request, all: remote.kind === 'all' },
					),
					(record) => operation.decode(record),
				);
			}
			case 'pull': {
				const operation = FILES_OPERATIONS['git.pull'];
				const { from, rebase, repository } = mutation;
				return send(
					operation.encode({ from, op: 'git.pull', rebase, repository, requestId, workspaceId }),
					(record) => operation.decode(record),
				);
			}
			case 'sync': {
				const operation = FILES_OPERATIONS['git.sync'];
				const request = { rebase: mutation.rebase, repository: mutation.repository, requestId };
				return send(operation.encode({ ...request, op: 'git.sync', workspaceId }), (record) =>
					operation.decode(record),
				);
			}
			case 'push': {
				const operation = FILES_OPERATIONS['git.push'];
				return send(
					operation.encode({
						branch: mutation.branch ?? undefined,
						force: mutation.force,
						op: 'git.push',
						remote: mutation.remote ?? undefined,
						repository: mutation.repository,
						requestId,
						setUpstream: mutation.setUpstream,
						tags: mutation.tags,
						workspaceId,
					}),
					(record) => operation.decode(record),
				);
			}
			case 'init': {
				const operation = FILES_OPERATIONS['git.init'];
				return send(
					operation.encode({ op: 'git.init', path: mutation.path, requestId, workspaceId }),
					(record) => operation.decode(record),
				);
			}
			case 'mark-safe': {
				const operation = FILES_OPERATIONS['git.mark-safe'];
				return send(
					operation.encode({ op: 'git.mark-safe', path: mutation.path, requestId, workspaceId }),
					(record) => operation.decode(record),
				);
			}
			case 'branch-fetch':
			case 'branch-move':
			case 'branch-rename-from':
			case 'branch-upstream':
			case 'merge-with':
			case 'pick':
			case 'push-refs':
			case 'rebase-onto':
			case 'reset':
			case 'revert':
			case 'rewrite':
			case 'sequence':
			case 'stash-branch':
			case 'stash-store': {
				const { decode, record } = serverGitGraphChange(mutation, { requestId, workspaceId });
				return send(record, decode);
			}
			default: {
				const { decode, record } = serverGitHistoryChange(mutation, { requestId, workspaceId });
				return send(record, decode);
			}
		}
	}

	/** Sends a paths change in as many requests as its paths need, in order. */
	async #mutatePaths(
		requestId: string,
		mutation: PathsMutation,
		send: (requestId: string, paths: string[]) => GitRun<GitMutationOutput>,
	): GitRun<GitMutationOutput> {
		const batches = filePathBatches(mutation.paths);
		if (batches.length === 0) return fileFailure('invalid-request');
		const items: Extract<GitMutationOutput, { readonly kind: 'cleaned' }>['items'][number][] = [];
		for (const [index, paths] of batches.entries()) {
			const result = await send(batchRequestId(requestId, index), [...paths]);
			if (result.kind === 'error') return result;
			if (result.value.kind === 'cleaned') items.push(...result.value.items);
		}
		return {
			kind: 'ok',
			value: mutation.op === 'clean' ? { items, kind: 'cleaned' } : { kind: 'done' },
		};
	}

	/** Sends the index content as Puts behind its opening request, the last one committing it. */
	#stageContent(
		laneId: bigint,
		requestId: string,
		mutation: Extract<GitMutation, { readonly op: 'stage-content' }>,
		signal: AbortSignal,
	): GitRun<GitMutationOutput> {
		const data = utf8.encode(mutation.text);
		const transfer = this.#channel.nextTransfer();
		const opening = this.#channel.request(
			FILES_OPERATIONS['git.stage-content'].encode({
				bom: mutation.bom,
				encoding: mutation.encoding,
				op: 'git.stage-content',
				path: mutation.path,
				repository: mutation.repository,
				requestId,
				size: data.byteLength,
				transfer: transfer.toString(),
				workspaceId: this.#workspaceId,
			}),
			(record) => FILES_OPERATIONS['git.stage-content'].decode(record),
			{ laneId, signal, timeoutMilliseconds: MUTATION_DEADLINE_MILLISECONDS },
		);
		return putServerData(this.#channel, laneId, transfer, data, opening, signal);
	}
}

type MutationDecode = (record: Uint8Array) => FilesReply<GitMutationOutput> | null;
