import type {
	FileDeleted,
	FileEntry,
	FileMutationPort,
	FileResult,
	FileTransferItem,
} from '../../../file-session';
import { FILES_OPERATIONS } from './files-contract';
import type { ServerFileChannel } from './ServerFileChannel';
import type { ServerFileRun } from './server-file-exchange';
import { onServerLane } from './server-file-upload';

type MutationRequests = {
	readonly [Name in keyof FileMutationPort]: Parameters<FileMutationPort[Name]>[0];
};

/**
 * How long a move, a copy, a deletion or a restore may take once sent: it walks a whole tree, which
 * on a slow disk or a network drive outlasts the connection's default by far, and its lane's close
 * is what cancels it.
 */
const TREE_DEADLINE_MILLISECONDS = 9 * 60 * 60 * 1000;

/**
 * A Workspace's file mutations over its Server connection. A creation or a rename is one request;
 * the walks over a tree each run on a lane of their own, whose close cancels the walk at the backend
 * when the caller gives up.
 */
export class ServerFileMutations implements FileMutationPort {
	readonly #channel: ServerFileChannel;
	readonly #onMoved: () => void;
	readonly #run: ServerFileRun;
	readonly #workspaceId: string;

	/** `onMoved` hears that a rename or a move took items to another path. */
	constructor(
		channel: ServerFileChannel,
		workspaceId: string,
		run: ServerFileRun,
		onMoved: () => void,
	) {
		this.#channel = channel;
		this.#onMoved = onMoved;
		this.#run = run;
		this.#workspaceId = workspaceId;
	}

	clipboard(paths: readonly string[], cut: boolean): Promise<FileResult<null>> {
		const operation = FILES_OPERATIONS['fs.clipboard'];
		return this.#run(new AbortController().signal, (signal) =>
			this.#channel.request(
				operation.encode({
					cut,
					op: 'fs.clipboard',
					paths: [...paths],
					workspaceId: this.#workspaceId,
				}),
				(answer) => operation.decode(answer),
				{ signal },
			),
		);
	}

	create(request: MutationRequests['create'], signal: AbortSignal): Promise<FileResult<FileEntry>> {
		const operation = FILES_OPERATIONS['fs.create'];
		return this.#run(signal, (combined) =>
			this.#channel.request(
				operation.encode({
					op: 'fs.create',
					path: request.path,
					requestId: request.requestId,
					type: request.type,
					workspaceId: this.#workspaceId,
				}),
				(answer) => operation.decode(answer),
				{ signal: combined },
			),
		);
	}

	async rename(
		request: MutationRequests['rename'],
		signal: AbortSignal,
	): Promise<FileResult<FileEntry>> {
		const operation = FILES_OPERATIONS['fs.rename'];
		const result = await this.#run(signal, (combined) =>
			this.#channel.request(
				operation.encode({
					from: request.from,
					op: 'fs.rename',
					requestId: request.requestId,
					to: request.to,
					workspaceId: this.#workspaceId,
				}),
				(answer) => operation.decode(answer),
				{ signal: combined },
			),
		);
		if (result.kind === 'ok') this.#onMoved();
		return result;
	}

	async transfer(
		request: MutationRequests['transfer'],
		signal: AbortSignal,
	): Promise<FileResult<readonly FileTransferItem[]>> {
		const fields = {
			conflict: request.conflict,
			requestId: request.requestId,
			sources: [...request.sources],
			targetDirectory: request.targetDirectory,
			workspaceId: this.#workspaceId,
		};
		const record =
			request.kind === 'copy'
				? FILES_OPERATIONS['fs.copy'].encode({ ...fields, op: 'fs.copy' })
				: FILES_OPERATIONS['fs.move'].encode({ ...fields, op: 'fs.move' });
		// Both answer with where each source went.
		const operation = FILES_OPERATIONS['fs.move'];
		const result = await this.#onLane(signal, (laneId, combined) =>
			this.#channel.request(record, (answer) => operation.decode(answer), {
				laneId,
				signal: combined,
				timeoutMilliseconds: TREE_DEADLINE_MILLISECONDS,
			}),
		);
		if (result.kind === 'ok' && request.kind === 'move') this.#onMoved();
		return result;
	}

	delete(
		request: MutationRequests['delete'],
		signal: AbortSignal,
	): Promise<FileResult<FileDeleted>> {
		const operation = FILES_OPERATIONS['fs.delete'];
		return this.#onLane(signal, (laneId, combined) =>
			this.#channel.request(
				operation.encode({
					capture: request.capture,
					mode: request.mode,
					op: 'fs.delete',
					paths: [...request.paths],
					requestId: request.requestId,
					workspaceId: this.#workspaceId,
				}),
				(answer) => operation.decode(answer),
				{ laneId, signal: combined, timeoutMilliseconds: TREE_DEADLINE_MILLISECONDS },
			),
		);
	}

	restore(
		request: MutationRequests['restore'],
		signal: AbortSignal,
	): ReturnType<FileMutationPort['restore']> {
		const operation = FILES_OPERATIONS['fs.restore'];
		return this.#onLane(signal, (laneId, combined) =>
			this.#channel.request(
				operation.encode({
					op: 'fs.restore',
					requestId: request.requestId,
					stash: request.stash,
					workspaceId: this.#workspaceId,
				}),
				(answer) => operation.decode(answer),
				{ laneId, signal: combined, timeoutMilliseconds: TREE_DEADLINE_MILLISECONDS },
			),
		);
	}

	#onLane<Value>(
		signal: AbortSignal,
		work: (laneId: bigint, signal: AbortSignal) => Promise<FileResult<Value>>,
	): Promise<FileResult<Value>> {
		return this.#run(signal, (combined) =>
			onServerLane(this.#channel, combined, (laneId) => work(laneId, combined)),
		);
	}
}
