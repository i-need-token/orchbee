import {
	type FileError,
	type FileExportFile,
	type FileResult,
	type FileTransferPort,
	filePathChild,
} from '../../../file-session';
import { fetchServerChunk, type ServerChunkAnswer } from './fetchServerChunk';
import { FILES_OPERATIONS } from './files-contract';
import type { ServerFileChannel } from './ServerFileChannel';
import { onServerLane } from './server-file-upload';
import { CANCELLED, fileFailure } from './server-file-exchange';

type ExportRequest = Parameters<FileTransferPort['export']>[0];

interface ServerFileExportOptions {
	readonly channel: ServerFileChannel;
	readonly request: ExportRequest;
	readonly signal: AbortSignal;
	readonly workspaceId: string;
}

/** An item of an export, by its names below the one it is for. */
interface ExportedEntry {
	readonly directory: boolean;
	readonly names: readonly string[];
	readonly skipped: boolean;
}

/** The files one export reads at once; each holds a lane, of which other requests take some too. */
const FILES_AT_ONCE = 4;
/** Failures that meet every item after the first, so they end the export. */
const ENDING: ReadonlySet<FileError['code']> = new Set([
	'cancelled',
	'disk-full',
	'remote-disconnected',
	'unavailable',
]);

/**
 * Hands a file or folder to the Client's target: all it holds is listed first, then its folders are
 * made in their order while its files are read several at a time, each on a lane of its own. A file is
 * read by its path, as the backend forgets an export ten minutes after its last request, which the
 * files before it may take longer than.
 */
export function exportServerFiles(options: ServerFileExportOptions): Promise<FileResult<null>> {
	return new ServerFileExport(options).run();
}

class ServerFileExport {
	readonly #channel: ServerFileChannel;
	/** What ended the export before its last item. */
	#ended: FileError | null = null;
	/** The folders that could not be made, by their names below the item. */
	readonly #failedFolders = new Set<string>();
	readonly #reading = new Set<Promise<void>>();
	readonly #request: ExportRequest;
	readonly #signal: AbortSignal;
	readonly #workspaceId: string;

	constructor({ channel, request, signal, workspaceId }: ServerFileExportOptions) {
		this.#channel = channel;
		this.#request = request;
		this.#signal = signal;
		this.#workspaceId = workspaceId;
	}

	async run(): Promise<FileResult<null>> {
		const listed = await this.#list();
		if (listed.kind === 'error') return listed;
		for (const entry of listed.value) {
			if (this.#over) break;
			await this.#take(entry);
		}
		await Promise.all(this.#reading);
		if (this.#signal.aborted) return CANCELLED;
		return this.#ended === null
			? { kind: 'ok', value: null }
			: { error: this.#ended, kind: 'error' };
	}

	get #over(): boolean {
		return this.#ended !== null || this.#signal.aborted;
	}

	/** The item and all it holds, each folder before what it holds. */
	async #list(): Promise<FileResult<readonly ExportedEntry[]>> {
		const { path } = this.#request;
		const exportId = this.#channel.nextSession().toString();
		const begin = FILES_OPERATIONS['fs.export-begin'];
		const begun = await this.#channel.request(
			begin.encode({
				export: exportId,
				op: 'fs.export-begin',
				paths: [path],
				workspaceId: this.#workspaceId,
			}),
			(record) => begin.decode(record),
			{ signal: this.#signal },
		);
		if (begun.kind === 'error') return begun;
		const operation = FILES_OPERATIONS['fs.export-entries'];
		const entries: ExportedEntry[] = [];
		let cursor: string | undefined;
		do {
			const page = await this.#channel.request(
				operation.encode({
					cursor,
					export: exportId,
					op: 'fs.export-entries',
					workspaceId: this.#workspaceId,
				}),
				(record) => operation.decode(record),
				{ signal: this.#signal },
			);
			if (page.kind === 'error') return page;
			for (const entry of page.value.entries) {
				entries.push({
					directory: entry.type === 'directory',
					names: entry.path.split('/').slice(1),
					skipped: entry.skipped,
				});
			}
			({ cursor } = page.value);
		} while (cursor !== undefined);
		const [item] = entries;
		if (item === undefined || item.names.length > 0) return fileFailure('failed');
		return { kind: 'ok', value: entries };
	}

	async #take(entry: ExportedEntry): Promise<void> {
		const { directory, names, skipped } = entry;
		if (this.#inFailedFolder(names)) return;
		if (skipped) {
			if (directory) this.#failedFolders.add(names.join('/'));
			this.#fail(names, null);
			return;
		}
		if (directory) {
			const error = await this.#request.target.folder(names);
			if (error === null) return;
			this.#failedFolders.add(names.join('/'));
			this.#fail(names, error);
			return;
		}
		while (this.#reading.size >= FILES_AT_ONCE) await Promise.race(this.#reading);
		if (this.#over) return;
		const reading: Promise<void> = this.#read(names).then((error) => {
			this.#reading.delete(reading);
			if (error !== null) this.#fail(names, error);
		});
		this.#reading.add(reading);
	}

	/**
	 * Reads a file into the target, as long as it is when the read opens, so one that grows meanwhile
	 * ends all the same; null once the target holds it whole, or why it does not.
	 */
	async #read(names: readonly string[]): Promise<FileError | null> {
		const { path, rules, target } = this.#request;
		const channel = this.#channel;
		const signal = this.#signal;
		const workspaceId = this.#workspaceId;
		const operation = FILES_OPERATIONS['fs.read'];
		const read = await onServerLane<null>(channel, signal, async (laneId) => {
			const transfer = channel.nextTransfer();
			const record = operation.encode({
				limit: Number.MAX_SAFE_INTEGER,
				mode: 'bytes',
				op: 'fs.read',
				path: names.reduce((folder, name) => filePathChild(folder, name, rules), path),
				transfer: transfer.toString(),
				workspaceId,
			});
			if (record === null) return fileFailure('invalid-request');
			const opening = channel.request(record, (answer) => operation.decode(answer), {
				laneId,
				signal,
			});
			const source = { channel, laneId, signal, transfer, workspaceId };
			// A small file needs no more than the chunk that goes with the request that opens it.
			const first = fetchServerChunk(source, 0);
			const facts = await opening;
			if (facts.kind === 'error') return facts;
			const file = await target.file(names);
			if (file.kind === 'error') return file;
			const error = await copyServerChunks(source, first, facts.value.size, file.value);
			if (error !== null) file.value.drop();
			return error === null ? { kind: 'ok', value: null } : { error, kind: 'error' };
		});
		return read.kind === 'error' ? read.error : null;
	}

	/** Whether an item lies in a folder the export left out. */
	#inFailedFolder(names: readonly string[]): boolean {
		if (this.#failedFolders.size === 0) return false;
		return names.some((_name, index) => this.#failedFolders.has(names.slice(0, index).join('/')));
	}

	/** The item's own failure ends the export, as one that meets every item does. */
	#fail(names: readonly string[], error: FileError | null): void {
		if (names.length === 0 || (error !== null && ENDING.has(error.code))) {
			this.#ended ??= error ?? { code: 'failed' };
			return;
		}
		if (!this.#over) this.#request.leftOut(names.at(-1) ?? '', error);
	}
}

/**
 * Copies the first `size` bytes of a read into a file, asking for several chunks ahead of it; null once
 * the file holds them, or why it does not.
 */
async function copyServerChunks(
	source: Parameters<typeof fetchServerChunk>[0],
	first: Promise<ServerChunkAnswer>,
	size: number,
	file: FileExportFile,
): Promise<FileError | null> {
	const { chunkLength, chunkWindow } = source.channel;
	const asked = [first];
	let next = chunkLength;
	let taken = 0;
	while (taken < size) {
		for (; asked.length < chunkWindow && next < size; next += chunkLength) {
			asked.push(fetchServerChunk(source, next));
		}
		const answer = await asked.shift();
		if (answer === undefined) return { code: 'failed' };
		if (answer.kind === 'error') return answer.error;
		const { data, end, offset } = answer.chunk;
		if (offset !== BigInt(taken)) return { code: 'failed' };
		const error = await file.write(data.subarray(0, size - taken));
		if (error !== null) return error;
		taken += data.byteLength;
		if (end !== null) break;
		if (data.byteLength !== chunkLength) return { code: 'failed' };
	}
	return file.close();
}
