import {
	type FileCapability,
	type FileContentPort,
	type FileEntry,
	type FileGrantPort,
	type FileGrantSource,
	type FileListPage,
	type FileMutationPort,
	type FilePickerPort,
	type FileResult,
	type FileRootEvent,
	type FileSearchPort,
	type FileStatItem,
	type FileTransferPort,
	type FileTreePort,
	type FileWorkspaceSession,
	TERMINAL_LINK_PLACES,
	filePathBatches,
} from '../../../file-session';
import { FILES_OPERATIONS } from './files-contract';
import type { ServerFileChannel, ServerFileServiceFollower } from './ServerFileChannel';
import { ServerFileMutations } from './ServerFileMutations';
import { ServerFilePickers } from './ServerFilePickers';
import { ServerFileRootStream } from './ServerFileRootStream';
import { ServerFileSearch } from './ServerFileSearch';
import { ServerFileTransfers } from './ServerFileTransfers';
import { ServerGitPort } from './ServerGitPort';
import { ServerLocalHistory } from './ServerLocalHistory';
import { readServerFile } from './readServerFile';
import { readServerFileHead } from './readServerFileHead';
import { writeServerFile } from './writeServerFile';
import { CANCELLED, fileFailure, untilAborted } from './server-file-exchange';

type FileListRequest = Parameters<FileTreePort['list']>[0];

/** One grant the session asked for, which the Server counts while it holds it. */
interface GrantRecord {
	/** The Workspace's files moved to another machine since, so the grant is of a file it left. */
	moved: boolean;
	/** The person let it go while it was being asked for; it is released once it lands. */
	released: boolean;
	readonly source: FileGrantSource;
	/** Asked for, held by the Server, or lost when the service restarted. */
	state: 'held' | 'lost' | 'pending';
}

interface ServerFileSessionOptions {
	readonly capabilities: ReadonlySet<FileCapability>;
	readonly channel: ServerFileChannel;
	/** The machine that holds the Workspace's files as the session opens. */
	readonly machine: string;
	/** The session closed, so its port forgets it. */
	readonly onClosed: () => void;
	/** Whether the Session still has the terminal; a Workspace's session never asks. */
	readonly placed: () => boolean;
	/** The session saved a file, or for null moved some, which Local History on its machine recorded. */
	readonly recorded: (path: string | null) => void;
	/** The terminal whose files it shows, by its Presentation; null for its Workspace's own. */
	readonly terminal: string | null;
	readonly workspaceId: string;
}

/** How the Server names this computer among the machines that hold a Workspace's files. */
const THIS_COMPUTER = 'local';

/** The paths `fs.stat` takes in one call, by the backend's bound. */
const PATHS_PER_STAT = 256;

/** The answer of a terminal's session once the Session no longer has the terminal. */
const TERMINAL_CLOSED = { error: { code: 'terminal-closed' }, kind: 'error' } as const;

/**
 * One Workspace's file session over a Server connection, or one of its terminals', whose requests
 * name that terminal's Presentation where a Workspace's name the Workspace. A request the caller gives up, or one
 * still running when the session closes, settles `cancelled` at once, but what the Server did for it
 * is still undone: a folder its listing loaded is released and a file it granted is ungranted. The
 * Server counts each grant, so this keeps one record per grant and ungrants each once; when the file
 * service restarts, which drops them, it grants them again once the service answers.
 *
 * The Server sends each request to the service of the machine that holds the Workspace's files now,
 * and a stream stays with the service it opened on, so the session follows the Workspace: when its
 * files move to another machine, its streams open again there, each follower getting a gap and that
 * machine's snapshot, and the grants and folders the machine it left held for it end with the
 * connection there. Requests already sent finish where they went.
 *
 * A terminal's session reads its files only while the Session has the terminal: from then on a read
 * and a grant are answered `terminal-closed` at once. What was edited before can still be saved, as
 * the machine still writes the files this connection was granted.
 */
export class ServerFileSession implements FileWorkspaceSession, ServerFileServiceFollower {
	readonly capabilities: ReadonlySet<FileCapability>;
	readonly content: FileContentPort;
	readonly git: ServerGitPort;
	readonly grants: FileGrantPort;
	readonly history: ServerLocalHistory;
	readonly mutations: FileMutationPort;
	readonly pickers: FilePickerPort;
	readonly search: FileSearchPort;
	readonly terminal: string | null;
	readonly transfers: FileTransferPort;
	readonly tree: FileTreePort;
	readonly workspaceId: string;
	readonly #abort = new AbortController();
	readonly #channel: ServerFileChannel;
	#closed = false;
	/** Every grant asked for and not yet given back, by path as it was granted. */
	readonly #granted = new Map<string, GrantRecord[]>();
	#machine: string;
	/** Folders this session holds loaded. */
	readonly #loaded = new Set<string>();
	readonly #onClosed: () => void;
	readonly #placed: () => boolean;
	readonly #root: ServerFileRootStream;
	/** What its requests name: the terminal, else the Workspace. */
	readonly #scope: string;
	readonly #unfollow: () => void;
	/** Folders listed and not released since, which a listing in flight holds once it lands. */
	readonly #wanted = new Set<string>();

	constructor(options: ServerFileSessionOptions) {
		const scope = options.terminal ?? options.workspaceId;
		this.#scope = scope;
		this.capabilities = options.capabilities;
		this.git = new ServerGitPort(options.channel, scope, (result) => this.#unplaced(result));
		const history = new ServerLocalHistory(options.channel, scope, (signal, run) =>
			this.#run(signal, run),
		);
		this.history = history;
		this.#machine = options.machine;
		this.mutations = new ServerFileMutations(
			options.channel,
			scope,
			(signal, run) => this.#run(signal, run),
			() => options.recorded(null),
		);
		this.pickers = new ServerFilePickers(options.channel, scope, (signal, run) =>
			this.#run(signal, run),
		);
		this.search = new ServerFileSearch(options.channel, scope, (signal, run) =>
			this.#run(signal, run),
		);
		this.transfers = new ServerFileTransfers(options.channel, scope, (signal, run) =>
			this.#run(signal, run),
		);
		this.terminal = options.terminal;
		this.workspaceId = options.workspaceId;
		this.#channel = options.channel;
		this.#onClosed = options.onClosed;
		this.#placed = options.placed;
		this.#root = new ServerFileRootStream(options.channel, scope);
		this.content = {
			guessEncoding: (path, signal) =>
				this.#runPlaced(signal, (combined) =>
					this.#channel.request(
						FILES_OPERATIONS['fs.guess-encoding'].encode({
							op: 'fs.guess-encoding',
							path,
							workspaceId: this.#scope,
						}),
						(answer) => FILES_OPERATIONS['fs.guess-encoding'].decode(answer),
						{ signal: combined },
					),
				),
			read: (request, signal) =>
				this.#runPlaced(signal, (combined) =>
					readServerFile(this.#channel, this.#scope, request, combined),
				),
			readHead: (request, signal) =>
				this.#runPlaced(signal, (combined) =>
					readServerFileHead(this.#channel, this.#scope, request, combined),
				),
			write: async (request, signal) => {
				const result = await this.#run(signal, (combined) =>
					writeServerFile(this.#channel, this.#scope, request, combined),
				);
				if (result.kind === 'ok') options.recorded(request.path);
				return result;
			},
		};
		this.grants = {
			closeRepository: (repository, signal) =>
				this.#repository('repository.close', repository, signal),
			consentRepository: (repository, signal) =>
				this.#repository('repository.consent', repository, signal),
			grant: (path, source, signal) => this.#grant(path, source, signal),
			ungrant: (paths) => this.#ungrant(paths),
		};
		this.tree = {
			list: (request, signal) => this.#run(signal, (combined) => this.#list(request, combined)),
			release: (paths) => this.#release(paths),
			rewatch: (signal) =>
				this.#run(signal, (combined) =>
					this.#channel.request(
						FILES_OPERATIONS['fs.rewatch'].encode({
							op: 'fs.rewatch',
							workspaceId: this.#scope,
						}),
						(answer) => FILES_OPERATIONS['fs.rewatch'].decode(answer),
						{ signal: combined },
					),
				),
			stat: (paths, signal) => this.#run(signal, (combined) => this.#stat(paths, combined)),
			statTerminalLink: (paths, signal) =>
				this.#run(signal, (combined) => this.#statTerminalLink(paths, combined)),
		};
		this.#unfollow = options.channel.follow(this);
	}

	/** The machine that holds the Workspace's files now, as the Server names it. */
	get machine(): string {
		return this.#machine;
	}

	/** That machine is another computer. */
	get remote(): boolean {
		return this.#machine !== THIS_COMPUTER;
	}

	subscribe(listener: (event: FileRootEvent) => void): () => void {
		return this.#root.subscribe(listener);
	}

	close(): void {
		if (this.#closed) return;
		this.#closed = true;
		this.#abort.abort();
		this.#unfollow();
		this.#root.close();
		this.git.close();
		this.history.close();
		this.#releaseFolders();
		const held: string[] = [];
		for (const [path, records] of this.#granted) {
			for (const record of records) {
				if (record.state === 'held') held.push(path);
				// A grant still in flight is given back once it lands.
				else record.released = true;
			}
		}
		this.#granted.clear();
		this.#sendUngrant(held);
		this.#onClosed();
	}

	/**
	 * Follows the Workspace to `machine`, which holds its files now. The grants its files had on the
	 * machine it left are of files there, so none is asked for again, and none is given back where
	 * the Server would send it, to the new machine's service, which may hold one of the same path.
	 */
	move(machine: string): void {
		if (this.#closed || machine === this.#machine) return;
		this.#machine = machine;
		this.#releaseFolders();
		for (const records of this.#granted.values()) {
			for (const record of records) record.moved = true;
		}
		this.#granted.clear();
		this.#root.restart();
		this.git.moved();
	}

	/** The Workspace's machine connected again, so the streams it lost open again at once. */
	retry(): void {
		if (this.#closed) return;
		this.#root.retry();
		this.git.retry();
	}

	ended(): void {
		this.#root.end();
	}

	lost(): void {
		for (const records of this.#granted.values()) {
			for (const record of records) {
				if (record.state === 'held') record.state = 'lost';
			}
		}
	}

	served(regained: boolean): void {
		this.#root.served();
		if (!regained || this.#closed) return;
		for (const [path, records] of this.#granted) {
			for (const record of records) {
				if (record.state === 'lost') void this.#ask(path, record);
			}
		}
	}

	/** Runs a request under the caller's signal and the session's, settling `cancelled` on either. */
	#run<Value>(
		signal: AbortSignal,
		request: (combined: AbortSignal) => Promise<FileResult<Value>>,
	): Promise<FileResult<Value>> {
		if (this.#closed) return Promise.resolve(CANCELLED);
		const combined = AbortSignal.any([signal, this.#abort.signal]);
		return untilAborted(request(combined), combined).then((result) => this.#unplaced(result));
	}

	/** Runs a request that a terminal's session serves only while the Session has the terminal. */
	#runPlaced<Value>(
		signal: AbortSignal,
		request: (combined: AbortSignal) => Promise<FileResult<Value>>,
	): Promise<FileResult<Value>> {
		return this.#hasTerminal() ? this.#run(signal, request) : Promise.resolve(TERMINAL_CLOSED);
	}

	/** Whether the Session still has the terminal whose files it shows; a Workspace's needs none. */
	#hasTerminal(): boolean {
		return this.terminal === null || this.#placed();
	}

	/**
	 * What a terminal's session that is refused fails as once the Session no longer has the
	 * terminal: `terminal-closed`, since no grant can bring its files back here. A Server or machine
	 * that no longer serves the terminal's files denies the call, and its machine still serves only
	 * the files this connection opened before the terminal closed, the rest being outside its scope.
	 */
	#unplaced<Value>(result: FileResult<Value>): FileResult<Value> {
		if (result.kind === 'ok') return result;
		const { code } = result.error;
		if (code !== 'denied' && code !== 'outside-scope') return result;
		return this.#hasTerminal() ? result : TERMINAL_CLOSED;
	}

	async #list(request: FileListRequest, signal: AbortSignal): Promise<FileResult<FileListPage>> {
		const { path } = request;
		const record = FILES_OPERATIONS['fs.list'].encode({
			cursor: request.cursor,
			ignoreRoot: request.ignoreRoot,
			op: 'fs.list',
			path,
			singleChild: request.singleChild,
			workspaceId: this.#scope,
		});
		if (record === null) return fileFailure('invalid-request');
		this.#wanted.add(path);
		const { loads } = this.#channel;
		await loads.list(this.#scope, path);
		const result = await this.#channel.request(
			record,
			(answer) => FILES_OPERATIONS['fs.list'].decode(answer),
			{ signal },
		);
		const loaded =
			result.kind === 'ok'
				? [path, ...result.value.descendants.map((descendant) => descendant.path)]
				: [];
		loads.listed(this.#scope, path, loaded);
		// A listing its caller gave up, or one released meanwhile, holds nothing.
		if (!signal.aborted && this.#wanted.has(path)) {
			for (const folder of loaded) {
				if (this.#loaded.has(folder)) continue;
				this.#loaded.add(folder);
				loads.hold(this.#scope, folder);
			}
		}
		// A listing nobody wants any longer gives its folders back.
		loads.settle(this.#scope, path);
		for (const folder of loaded) loads.settle(this.#scope, folder);
		return result;
	}

	/** Gives back every folder the session holds loaded, and forgets the listings it waits for. */
	#releaseFolders(): void {
		const { loads } = this.#channel;
		for (const folder of this.#loaded) loads.drop(this.#scope, folder);
		this.#loaded.clear();
		this.#wanted.clear();
	}

	#release(paths: readonly string[]): void {
		for (const path of paths) {
			this.#wanted.delete(path);
			if (!this.#loaded.delete(path)) continue;
			this.#channel.loads.drop(this.#scope, path);
		}
	}

	async #stat(
		paths: readonly string[],
		signal: AbortSignal,
	): Promise<FileResult<readonly FileStatItem[]>> {
		if (paths.length === 0) return { kind: 'ok', value: [] };
		if (paths.length > PATHS_PER_STAT) return fileFailure('invalid-request');
		// Long paths can outgrow one request's record, so they go in several at once.
		const results = await Promise.all(
			filePathBatches(paths).map(async (batch) => {
				const result = await this.#channel.request(
					FILES_OPERATIONS['fs.stat'].encode({
						op: 'fs.stat',
						paths: [...batch],
						workspaceId: this.#scope,
					}),
					(answer) => FILES_OPERATIONS['fs.stat'].decode(answer),
					{ signal },
				);
				// Each path has its item, in the order asked.
				if (result.kind === 'ok' && result.value.length !== batch.length) {
					return fileFailure('failed');
				}
				return result;
			}),
		);
		const items: FileStatItem[] = [];
		for (const result of results) {
			if (result.kind === 'error') return result;
			items.push(...result.value);
		}
		return { kind: 'ok', value: items };
	}

	/** `fs.stat` of the places a terminal link may name, wherever they lie: one item each, in order. */
	async #statTerminalLink(
		paths: readonly string[],
		signal: AbortSignal,
	): Promise<FileResult<readonly FileStatItem[]>> {
		if (paths.length === 0) return { kind: 'ok', value: [] };
		if (paths.length > TERMINAL_LINK_PLACES) return fileFailure('invalid-request');
		const result = await this.#channel.request(
			FILES_OPERATIONS['fs.stat'].encode({
				op: 'fs.stat',
				paths: [...paths],
				source: 'terminal-link',
				workspaceId: this.#scope,
			}),
			(answer) => FILES_OPERATIONS['fs.stat'].decode(answer),
			{ signal },
		);
		return result.kind === 'ok' && result.value.length !== paths.length
			? fileFailure('failed')
			: result;
	}

	#grant(
		path: string,
		source: FileGrantSource,
		signal: AbortSignal,
	): Promise<FileResult<FileEntry | null>> {
		if (this.#closed || signal.aborted) return Promise.resolve(CANCELLED);
		if (!this.#hasTerminal()) return Promise.resolve(TERMINAL_CLOSED);
		const record: GrantRecord = { moved: false, released: false, source, state: 'pending' };
		let records = this.#granted.get(path);
		if (records === undefined) {
			records = [];
			this.#granted.set(path, records);
		}
		records.push(record);
		const combined = AbortSignal.any([signal, this.#abort.signal]);
		return new Promise((resolve) => {
			let settled = false;
			// A caller that gives up never ungrants, so the grant is given back once it lands.
			const abandon = (): void => {
				if (settled) return;
				settled = true;
				if (record.state === 'held') {
					this.#forget(path, record);
					this.#sendUngrant([path]);
				} else {
					record.released = true;
				}
				resolve(CANCELLED);
			};
			combined.addEventListener('abort', abandon, { once: true });
			void this.#ask(path, record, combined).then((result) => {
				combined.removeEventListener('abort', abandon);
				if (settled) return;
				settled = true;
				resolve(this.#unplaced(result));
			});
		});
	}

	/**
	 * Asks the Server for one grant, a new one or one a restart dropped, and settles its record;
	 * `signal` gives up only while it waits to be sent.
	 */
	async #ask(
		path: string,
		record: GrantRecord,
		signal?: AbortSignal,
	): Promise<FileResult<FileEntry | null>> {
		const regrant = record.state === 'lost';
		const restarts = this.#channel.restarts;
		record.state = 'pending';
		const result = await this.#channel.request(
			FILES_OPERATIONS['fs.grant'].encode({
				op: 'fs.grant',
				path,
				source: record.source,
				workspaceId: this.#scope,
			}),
			(answer) => FILES_OPERATIONS['fs.grant'].decode(answer),
			{ signal },
		);
		// A grant of a file on the machine the Workspace left stays there until the connection ends.
		if (record.moved) return result;
		if (result.kind === 'ok') {
			if (record.released || this.#closed) {
				this.#forget(path, record);
				this.#sendUngrant([path]);
			} else if (this.#channel.restarts === restarts) {
				record.state = 'held';
			} else {
				// The process that granted it may be the one a restart ended, so it is asked again.
				record.state = 'lost';
				void this.#ask(path, record);
			}
			return result;
		}
		const { error } = result;
		const restarted =
			error.code === 'unavailable' &&
			(error.reason === 'restarting' || error.reason === 'crashed-repeatedly');
		// A grant the person holds is asked for again once the service answers; a new one just fails.
		if (regrant && restarted && !record.released && !this.#closed) record.state = 'lost';
		else this.#forget(path, record);
		return result;
	}

	#ungrant(paths: readonly string[]): void {
		const sent: string[] = [];
		for (const path of paths) {
			const records = this.#granted.get(path);
			if (records === undefined) continue;
			// Give back one grant: a held one first, else one a restart dropped, else one in flight.
			const record =
				records.find((candidate) => candidate.state === 'held') ??
				records.find((candidate) => candidate.state === 'lost') ??
				records.find((candidate) => !candidate.released);
			if (record === undefined) continue;
			if (record.state === 'pending') {
				record.released = true;
				continue;
			}
			if (record.state === 'held') sent.push(path);
			this.#forget(path, record);
		}
		this.#sendUngrant(sent);
	}

	#forget(path: string, record: GrantRecord): void {
		const records = this.#granted.get(path);
		if (records === undefined) return;
		const index = records.indexOf(record);
		if (index >= 0) records.splice(index, 1);
		if (records.length === 0) this.#granted.delete(path);
	}

	/** Gives grants back; this outlives the session, since the Server holds them until it hears. */
	#sendUngrant(paths: readonly string[]): void {
		for (const batch of filePathBatches(paths)) {
			void this.#channel.request(
				FILES_OPERATIONS['fs.ungrant'].encode({
					op: 'fs.ungrant',
					paths: [...batch],
					workspaceId: this.#scope,
				}),
				(answer) => FILES_OPERATIONS['fs.ungrant'].decode(answer),
			);
		}
	}

	#repository(
		op: 'repository.close' | 'repository.consent',
		repository: string,
		signal: AbortSignal,
	): Promise<FileResult<null>> {
		const workspaceId = this.#scope;
		const record =
			op === 'repository.close'
				? FILES_OPERATIONS[op].encode({ op, repository, workspaceId })
				: FILES_OPERATIONS[op].encode({ op, repository, workspaceId });
		return this.#run(signal, (combined) =>
			this.#channel.request(record, (answer) => FILES_OPERATIONS[op].decode(answer), {
				signal: combined,
			}),
		);
	}
}
