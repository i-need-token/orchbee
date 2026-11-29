import type {
	FileFindResult,
	FileList,
	FileListQuery,
	FileResult,
	FileSearchPort,
	FileStatItem,
	FileTextFile,
	FileTextQuery,
	FileTextSearchEnd,
} from '../../../file-session';
import { FILES_OPERATIONS } from './files-contract';
import type { ServerFileChannel } from './ServerFileChannel';
import { CANCELLED, fileFailure } from './server-file-exchange';
import { onServerLane } from './server-file-upload';

/**
 * How long a query waits for its list: listing a large tree takes rg a while, and the lane it holds
 * is what cancels it.
 */
const FIND_DEADLINE_MILLISECONDS = 10 * 60 * 1000;

type SessionRun = <Value>(
	signal: AbortSignal,
	request: (combined: AbortSignal) => Promise<FileResult<Value>>,
) => Promise<FileResult<Value>>;

/** Globs as the contract carries them: absent when there are none. */
function globs(patterns: readonly string[]): string[] | undefined {
	return patterns.length === 0 ? undefined : [...patterns];
}

/**
 * Quick Open's file lists and typed paths, and the Search view's text searches, over a Server
 * connection. Each list is a `cache` of the connection, made by its first query; each query holds a
 * lane of its own, whose closing stops it when the caller gives it up, while the list goes on being
 * made for the next. A text search holds one lane from its start to its last batch, which it takes
 * one at a time; closing the lane ends the search on the Server.
 */
export class ServerFileSearch implements FileSearchPort {
	readonly #channel: ServerFileChannel;
	readonly #run: SessionRun;
	readonly #workspaceId: string;

	constructor(channel: ServerFileChannel, workspaceId: string, run: SessionRun) {
		this.#channel = channel;
		this.#run = run;
		this.#workspaceId = workspaceId;
	}

	list(query: FileListQuery): FileList {
		const channel = this.#channel;
		const workspaceId = this.#workspaceId;
		const cache = String(channel.nextSearch());
		let closed = false;
		const operation = FILES_OPERATIONS['search.find-files'];
		return {
			close: () => {
				if (closed) return;
				closed = true;
				const closing = FILES_OPERATIONS['search.close-cache'];
				void channel.request(
					closing.encode({ cache, op: 'search.close-cache', workspaceId }),
					(answer) => closing.decode(answer),
				);
			},
			find: (text, maximum, signal) => {
				if (closed) return Promise.resolve(CANCELLED);
				const record = operation.encode({
					cache,
					excludes: globs(query.excludes),
					folders: [...query.folders],
					followSymlinks: query.followSymlinks,
					includes: globs(query.includes),
					maxResults: maximum,
					op: 'search.find-files',
					query: text,
					useIgnoreFiles: query.useIgnoreFiles,
					useParentIgnoreFiles: query.useParentIgnoreFiles,
					workspaceId,
				});
				if (record === null) return Promise.resolve(fileFailure('invalid-request'));
				return this.#run<FileFindResult>(signal, (combined) =>
					onServerLane(channel, combined, (laneId) =>
						channel.request(record, (answer) => operation.decode(answer), {
							laneId,
							timeoutMilliseconds: FIND_DEADLINE_MILLISECONDS,
						}),
					),
				);
			},
		};
	}

	text(
		query: FileTextQuery,
		onFiles: (files: readonly FileTextFile[]) => void,
		signal: AbortSignal,
	): Promise<FileResult<FileTextSearchEnd>> {
		const channel = this.#channel;
		const workspaceId = this.#workspaceId;
		const search = String(channel.nextSearch());
		const starting = FILES_OPERATIONS['search.text'];
		const next = FILES_OPERATIONS['search.next'];
		const record = starting.encode({
			caseSensitive: query.caseSensitive,
			excludes: globs(query.excludes),
			folders: query.folders.map((folder) => ({
				includes: globs(folder.includes),
				path: folder.path,
			})),
			followSymlinks: query.followSymlinks,
			includes: globs(query.includes),
			maxResults: query.maxResults,
			multiline: query.multiline,
			op: 'search.text',
			pattern: query.pattern,
			preview: { ...query.preview },
			regex: query.regex,
			search,
			useIgnoreFiles: query.useIgnoreFiles,
			useParentIgnoreFiles: query.useParentIgnoreFiles,
			wholeWord: query.wholeWord,
			workspaceId,
		});
		const taking = next.encode({ op: 'search.next', search, workspaceId });
		if (record === null || taking === null) return Promise.resolve(fileFailure('invalid-request'));
		return this.#run(signal, (combined) =>
			onServerLane(channel, combined, async (laneId): Promise<FileResult<FileTextSearchEnd>> => {
				const started = await channel.request(record, (answer) => starting.decode(answer), {
					laneId,
				});
				if (started.kind === 'error') return started;
				// The Server answers each call within 250 ms, with what results wait or none.
				for (;;) {
					const batch = await channel.request(taking, (answer) => next.decode(answer), { laneId });
					if (combined.aborted) return CANCELLED;
					if (batch.kind === 'error') return batch;
					const { done, files, limitHit, omittedLongLines, symlinkLoops } = batch.value;
					if (files.length > 0) onFiles(files);
					if (done) return { kind: 'ok', value: { limitHit, omittedLongLines, symlinkLoops } };
				}
			}),
		);
	}

	statTyped(path: string, signal: AbortSignal): Promise<FileResult<FileStatItem>> {
		const operation = FILES_OPERATIONS['fs.stat'];
		return this.#run(signal, async (combined): Promise<FileResult<FileStatItem>> => {
			const result = await this.#channel.request(
				operation.encode({
					op: 'fs.stat',
					paths: [path],
					source: 'quick-open',
					workspaceId: this.#workspaceId,
				}),
				(answer) => operation.decode(answer),
				{ signal: combined },
			);
			if (result.kind === 'error') return result;
			const [item] = result.value;
			return item === undefined || result.value.length !== 1
				? fileFailure('failed')
				: { kind: 'ok', value: item };
		});
	}
}
