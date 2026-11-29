import type {
	FileFindResult,
	FileList,
	FileListQuery,
	FileResult,
	FileSearchPort,
	FileStatItem,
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

/**
 * Quick Open's file lists and typed paths over a Server connection. Each list is a `cache` of the
 * connection, made by its first query; each query holds a lane of its own, whose closing stops it
 * when the caller gives it up, while the list goes on being made for the next.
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
					excludes: query.excludes.length === 0 ? undefined : [...query.excludes],
					folders: [...query.folders],
					followSymlinks: query.followSymlinks,
					includes: query.includes.length === 0 ? undefined : [...query.includes],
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
