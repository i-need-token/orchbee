import {
	type FileError,
	type FileImportItem,
	type FileImportOutcome,
	type FileResult,
	type FileTransferPort,
	fileRequestId,
} from '../../../file-session';
import { admitsFilesImportItem, FILES_OPERATIONS } from './files-contract';
import type { ServerFileChannel } from './ServerFileChannel';
import { exportServerFiles } from './exportServerFiles';
import { onServerLane, putServerBlob } from './server-file-upload';
import { CANCELLED, fileFailure } from './server-file-exchange';

type ImportRequest = Parameters<FileTransferPort['import']>[0];
type WireItem = Parameters<
	(typeof FILES_OPERATIONS)['fs.import-items']['encode']
>[0]['items'][number];

/** Runs a request under the caller's signal and the session's, as the session runs every request. */
type ServerFileRun = <Value>(
	signal: AbortSignal,
	request: (combined: AbortSignal) => Promise<FileResult<Value>>,
) => Promise<FileResult<Value>>;

interface ServerFileImportOptions {
	readonly channel: ServerFileChannel;
	readonly request: ImportRequest;
	readonly signal: AbortSignal;
	readonly workspaceId: string;
}

/**
 * How long a declaration or a file may take once sent: the one may first remove a whole tree, and
 * the other answers after its last Put. Cancelling ends either at once.
 */
const IMPORT_DEADLINE_MILLISECONDS = 9 * 60 * 60 * 1000;
/** The items one import declares and one request carries, by the backend's bounds. */
const ITEMS_PER_IMPORT = 100_000;
const ITEMS_PER_REQUEST = 1000;
/** Room for a request's items in its 16 KiB record, after its other members. */
const ITEM_BYTES_PER_REQUEST = 16_384 - 512;
/** The files one import brings at once; each holds a lane, of which reads take some too. */
const FILES_AT_ONCE = 4;
/** Failures that meet every item after the first, so they end the import. */
const ENDING: ReadonlySet<FileError['code']> = new Set([
	'disk-full',
	'remote-disconnected',
	'unavailable',
]);

const utf8 = new TextEncoder();

function wireItem({ conflict, content, path }: FileImportItem): WireItem {
	return content === null
		? { conflict, path, type: 'directory' }
		: { conflict, path, size: content.size, type: 'file' };
}

function jsonBytes(value: unknown): number {
	return utf8.encode(JSON.stringify(value)).byteLength + 1;
}

/** The folder of a declared path; null at the top. */
function folderOf(path: string): string | null {
	const end = path.lastIndexOf('/');
	return end < 0 ? null : path.slice(0, end);
}

/**
 * A Workspace's transfers over its Server connection. An import declares its items in order, as many
 * to a request as its record holds, and brings the declared files several at a time, each on a lane
 * of its own whose close drops what had not arrived whole. An export lists all it holds first, then
 * reads its files several at a time.
 */
export class ServerFileTransfers implements FileTransferPort {
	readonly #channel: ServerFileChannel;
	readonly #run: ServerFileRun;
	readonly #workspaceId: string;

	constructor(channel: ServerFileChannel, workspaceId: string, run: ServerFileRun) {
		this.#channel = channel;
		this.#run = run;
		this.#workspaceId = workspaceId;
	}

	export(
		request: Parameters<FileTransferPort['export']>[0],
		signal: AbortSignal,
	): Promise<FileResult<null>> {
		return this.#run(signal, (combined) =>
			exportServerFiles({
				channel: this.#channel,
				request,
				signal: combined,
				workspaceId: this.#workspaceId,
			}),
		);
	}

	import(request: ImportRequest, signal: AbortSignal): Promise<FileResult<null>> {
		return this.#run(signal, (combined) =>
			new ServerFileImport({
				channel: this.#channel,
				request,
				signal: combined,
				workspaceId: this.#workspaceId,
			}).run(),
		);
	}
}

/** One import, from its first declaration to its end. */
class ServerFileImport {
	readonly #bringing = new Set<Promise<void>>();
	readonly #channel: ServerFileChannel;
	#declared = 0;
	/** What ended the import before its last item. */
	#ended: FileError | null = null;
	/** Why each declared folder that failed did, by its declared path. */
	readonly #failedFolders = new Map<string, FileError>();
	readonly #import: string;
	readonly #request: ImportRequest;
	readonly #signal: AbortSignal;
	readonly #workspaceId: string;

	constructor({ channel, request, signal, workspaceId }: ServerFileImportOptions) {
		this.#channel = channel;
		this.#import = channel.nextSession().toString();
		this.#request = request;
		this.#signal = signal;
		this.#workspaceId = workspaceId;
	}

	async run(): Promise<FileResult<null>> {
		try {
			await this.#declareAll();
			await Promise.all(this.#bringing);
		} finally {
			if (this.#declared > 0) this.#end();
		}
		if (this.#signal.aborted) return CANCELLED;
		return this.#ended === null
			? { kind: 'ok', value: null }
			: { error: this.#ended, kind: 'error' };
	}

	get #over(): boolean {
		return this.#ended !== null || this.#signal.aborted;
	}

	async #declareAll(): Promise<void> {
		// The first request names the target folder too.
		const room = ITEM_BYTES_PER_REQUEST - jsonBytes(this.#request.targetDirectory);
		let batch: FileImportItem[] = [];
		let bytes = 0;
		for await (const item of this.#request.items) {
			if (this.#over) return;
			const size = jsonBytes(wireItem(item));
			if (batch.length > 0 && (batch.length === ITEMS_PER_REQUEST || bytes + size > room)) {
				await this.#declare(batch);
				batch = [];
				bytes = 0;
				if (this.#over) return;
			}
			if (!this.#admits(item)) continue;
			batch.push(item);
			bytes += size;
		}
		if (batch.length > 0 && !this.#over) await this.#declare(batch);
	}

	/** Whether an item can be declared; one that cannot settles at once. */
	#admits(item: FileImportItem): boolean {
		const failure =
			this.#folderFailure(item.path) ??
			(admitsFilesImportItem(wireItem(item)) ? null : ({ code: 'invalid-name' } as const));
		if (failure !== null) this.#fail(item, failure);
		return failure === null;
	}

	/** Declares items, which are numbered on from those before, and brings the files among them. */
	async #declare(batch: readonly FileImportItem[]): Promise<void> {
		if (this.#declared + batch.length > ITEMS_PER_IMPORT) {
			this.#ended = { code: 'too-large' };
			return;
		}
		const items = batch.map(wireItem);
		const first = this.#declared;
		const record =
			first === 0
				? FILES_OPERATIONS['fs.import-begin'].encode({
						import: this.#import,
						items,
						op: 'fs.import-begin',
						requestId: fileRequestId(),
						targetDirectory: this.#request.targetDirectory,
						workspaceId: this.#workspaceId,
					})
				: FILES_OPERATIONS['fs.import-items'].encode({
						import: this.#import,
						items,
						op: 'fs.import-items',
						workspaceId: this.#workspaceId,
					});
		this.#declared += batch.length;
		// Both answer with how the folders among the items ended.
		const operation = FILES_OPERATIONS['fs.import-items'];
		const result = await this.#channel.request(record, (answer) => operation.decode(answer), {
			signal: this.#signal,
			timeoutMilliseconds: IMPORT_DEADLINE_MILLISECONDS,
		});
		if (result.kind === 'error') {
			this.#ended ??= result.error;
			return;
		}
		const folders = new Map(result.value.map((outcome) => [outcome.index, outcome]));
		for (const [offset, item] of batch.entries()) {
			const { content } = item;
			const index = first + offset;
			if (content === null) {
				const outcome = folders.get(index);
				if (outcome?.kind === 'ok') {
					this.#settle({ item, kind: 'imported', path: outcome.path });
				} else {
					this.#fail(item, outcome?.error ?? { code: 'failed' });
				}
				continue;
			}
			const failure = this.#folderFailure(item.path);
			if (failure !== null) {
				this.#fail(item, failure);
				continue;
			}
			while (this.#bringing.size >= FILES_AT_ONCE) await Promise.race(this.#bringing);
			if (this.#over) return;
			const bringing: Promise<void> = this.#bring(item, content, index).then(() => {
				this.#bringing.delete(bringing);
			});
			this.#bringing.add(bringing);
		}
	}

	/** Brings one file's content, on a lane of its own. */
	async #bring(item: FileImportItem, content: Blob, index: number): Promise<void> {
		const operation = FILES_OPERATIONS['fs.import-file'];
		const result = await onServerLane<FileImportOutcome>(
			this.#channel,
			this.#signal,
			async (laneId) => {
				const transfer = this.#channel.nextTransfer();
				const record = operation.encode({
					import: this.#import,
					index,
					op: 'fs.import-file',
					transfer: transfer.toString(),
					workspaceId: this.#workspaceId,
				});
				if (record === null) return fileFailure('invalid-request');
				const opening = this.#channel.request(record, (answer) => operation.decode(answer), {
					laneId,
					signal: this.#signal,
					timeoutMilliseconds: IMPORT_DEADLINE_MILLISECONDS,
				});
				const arrived = await putServerBlob(
					this.#channel,
					laneId,
					transfer,
					content,
					opening,
					this.#signal,
				);
				if (arrived === null) return { kind: 'ok', value: { item, kind: 'unreadable' } };
				if (arrived.kind === 'error') return arrived;
				return { kind: 'ok', value: { item, kind: 'imported', path: arrived.value } };
			},
		);
		if (result.kind === 'ok') {
			this.#settle(result.value);
			return;
		}
		if (ENDING.has(result.error.code)) this.#ended ??= result.error;
		this.#fail(item, result.error);
	}

	/** Why the folder an item lies in failed, if it did. */
	#folderFailure(path: string): FileError | null {
		if (this.#failedFolders.size === 0) return null;
		for (let folder = folderOf(path); folder !== null; folder = folderOf(folder)) {
			const failure = this.#failedFolders.get(folder);
			if (failure !== undefined) return failure;
		}
		return null;
	}

	#fail(item: FileImportItem, error: FileError): void {
		if (item.content === null) this.#failedFolders.set(item.path, error);
		this.#settle({ error, item, kind: 'failed' });
	}

	#settle(outcome: FileImportOutcome): void {
		if (!this.#signal.aborted) this.#request.settled(outcome);
	}

	/** Closes the import at the backend, which keeps it open until then. */
	#end(): void {
		const operation = FILES_OPERATIONS['fs.import-end'];
		void this.#channel.request(
			operation.encode({
				import: this.#import,
				op: 'fs.import-end',
				workspaceId: this.#workspaceId,
			}),
			(answer) => operation.decode(answer),
		);
	}
}
