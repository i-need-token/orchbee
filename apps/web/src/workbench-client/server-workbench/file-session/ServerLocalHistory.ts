import type { FileResult, LocalHistoryEntry, LocalHistoryPort } from '../../../file-session';
import { FILES_OPERATIONS } from './files-contract';
import type { ServerFileChannel } from './ServerFileChannel';
import type { ServerFileRun } from './server-file-exchange';

type HistoryRequests = {
	readonly [Name in keyof LocalHistoryPort]: Parameters<LocalHistoryPort[Name]>[0];
};

/**
 * When a change the backend answered is told, in milliseconds: the backend records a save, a
 * restore or a move only once its answer went out, so it is told once that has most likely happened
 * and again once a slow disk has had its time.
 */
const RECORDED_AFTER_MILLISECONDS = [300, 2000];

/** A Workspace's Local History over its Server connection. */
export class ServerLocalHistory implements LocalHistoryPort {
	readonly #channel: ServerFileChannel;
	readonly #listeners = new Set<(path: string | null) => void>();
	readonly #run: ServerFileRun;
	readonly #timers = new Set<ReturnType<typeof setTimeout>>();
	readonly #workspaceId: string;

	constructor(channel: ServerFileChannel, workspaceId: string, run: ServerFileRun) {
		this.#channel = channel;
		this.#run = run;
		this.#workspaceId = workspaceId;
	}

	subscribe(listener: (path: string | null) => void): () => void {
		this.#listeners.add(listener);
		return () => this.#listeners.delete(listener);
	}

	/** Tells that this session saved, restored or moved a file, or null for what a move took along. */
	recorded(path: string | null): void {
		if (this.#listeners.size === 0) return;
		for (const delay of RECORDED_AFTER_MILLISECONDS) {
			const timer = setTimeout(() => {
				this.#timers.delete(timer);
				this.#changed(path);
			}, delay);
			this.#timers.add(timer);
		}
	}

	close(): void {
		for (const timer of this.#timers) clearTimeout(timer);
		this.#timers.clear();
		this.#listeners.clear();
	}

	async delete(request: HistoryRequests['delete'], signal: AbortSignal): Promise<FileResult<null>> {
		const operation = FILES_OPERATIONS['history.delete'];
		const result = await this.#run(signal, (combined) =>
			this.#channel.request(
				operation.encode({
					entries: [...request.entries],
					op: 'history.delete',
					path: request.path,
					requestId: request.requestId,
					workspaceId: this.#workspaceId,
				}),
				(answer) => operation.decode(answer),
				{ signal: combined },
			),
		);
		if (result.kind === 'ok') this.#changed(request.path);
		return result;
	}

	async files(signal: AbortSignal): Promise<FileResult<readonly string[]>> {
		const operation = FILES_OPERATIONS['history.files'];
		const files: string[] = [];
		for (;;) {
			const after = files.at(-1);
			const result = await this.#run(signal, (combined) =>
				this.#channel.request(
					operation.encode({ after, op: 'history.files', workspaceId: this.#workspaceId }),
					(answer) => operation.decode(answer),
					{ signal: combined },
				),
			);
			if (result.kind === 'error') return result;
			files.push(...result.value.paths);
			if (!result.value.more || result.value.paths.length === 0) {
				return { kind: 'ok', value: files };
			}
		}
	}

	list(path: string, signal: AbortSignal): Promise<FileResult<readonly LocalHistoryEntry[]>> {
		const operation = FILES_OPERATIONS['history.list'];
		return this.#run(signal, (combined) =>
			this.#channel.request(
				operation.encode({ op: 'history.list', path, workspaceId: this.#workspaceId }),
				(answer) => operation.decode(answer),
				{ signal: combined },
			),
		);
	}

	locate(request: HistoryRequests['locate'], signal: AbortSignal): Promise<FileResult<string>> {
		const operation = FILES_OPERATIONS['history.locate'];
		return this.#run(signal, (combined) =>
			this.#channel.request(
				operation.encode({
					entry: request.entry,
					op: 'history.locate',
					path: request.path,
					workspaceId: this.#workspaceId,
				}),
				(answer) => operation.decode(answer),
				{ signal: combined },
			),
		);
	}

	async rename(request: HistoryRequests['rename'], signal: AbortSignal): Promise<FileResult<null>> {
		const operation = FILES_OPERATIONS['history.rename'];
		const result = await this.#run(signal, (combined) =>
			this.#channel.request(
				operation.encode({
					entry: request.entry,
					label: request.label,
					op: 'history.rename',
					path: request.path,
					requestId: request.requestId,
					workspaceId: this.#workspaceId,
				}),
				(answer) => operation.decode(answer),
				{ signal: combined },
			),
		);
		if (result.kind === 'ok') this.#changed(request.path);
		return result;
	}

	async restore(
		request: HistoryRequests['restore'],
		signal: AbortSignal,
	): Promise<FileResult<null>> {
		const operation = FILES_OPERATIONS['history.restore'];
		const result = await this.#run(signal, (combined) =>
			this.#channel.request(
				operation.encode({
					entry: request.entry,
					op: 'history.restore',
					path: request.path,
					requestId: request.requestId,
					workspaceId: this.#workspaceId,
				}),
				(answer) => operation.decode(answer),
				{ signal: combined },
			),
		);
		if (result.kind === 'ok') this.recorded(request.path);
		return result;
	}

	#changed(path: string | null): void {
		for (const listener of this.#listeners) listener(path);
	}
}
