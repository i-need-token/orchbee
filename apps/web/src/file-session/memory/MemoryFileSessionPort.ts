import type { FileError, FileResult } from '../file-error';
import type { FileGrantSource } from '../file-grant-port';
import type { FilePathRules } from '../file-resource';
import { filePathKey } from '../filePathKey';
import type {
	FileCapability,
	FileChange,
	FileRoot,
	FileRootEvent,
	FileSessionPort,
	FileWatchState,
	FileWorkspaceSession,
} from '../file-session-port';
import type { FileFindResult, FileNamesResult, FileTextSearchEnd } from '../file-search-port';
import { TERMINAL_LINK_PLACES, type FileListPage, type FileStatItem } from '../file-tree-port';
import { MemoryAnswering } from './MemoryAnswering';
import { MemoryFileSystem, type MemoryFileOptions, type MemoryNode } from './MemoryFileSystem';
import { MemoryGit } from './MemoryGit';
import { MemoryMutations } from './MemoryMutations';
import { MemoryTransfers } from './MemoryTransfers';
import { memoryDigest, memoryVersion, readMemoryContent, readMemoryHead } from './memory-content';
import { searchMemoryText, type MemoryTextFound } from './searchMemoryText';
import { filePathChild, filePathParent, isFilePathWithin } from '../file-paths';
import type { MemoryRootStream, MemorySessionState } from './memory-session-state';

type FileRootUpdate = Extract<FileRootEvent, { readonly kind: 'update' }>;
type FileListing = FileListPage['descendants'][number];

/** How the in-memory machine behaves. */
interface MemoryFileSessionOptions {
	/** `manual` holds every answer until `flush`; `immediate`, the default, answers in order. */
	readonly answering?: 'immediate' | 'manual' | undefined;
	/** The negotiated capabilities; `files` alone by default. */
	readonly capabilities?: readonly FileCapability[] | undefined;
	readonly machine?: string | undefined;
	/** Entries per listing and status page; the backend's bound, 2,000, by default. */
	readonly pageSize?: number | undefined;
	/** The machine's path rules; Linux's by default. */
	readonly rules?: FilePathRules | undefined;
}

/** What an overflowing session's root streams lost: the folders a rescan names and the watch state. */
interface MemoryLostUpdates {
	/** By comparison key. */
	readonly folders: Map<string, string>;
	watch: FileWatchState | null;
}

/** A grant the machine admitted, in the order it admitted them. */
interface MemoryGrant {
	readonly path: string;
	readonly source: FileGrantSource;
	readonly workspaceId: string;
}

interface MemoryListCursor {
	readonly offset: number;
	readonly path: string;
	readonly session: MemorySessionState;
}

const LINUX_RULES: FilePathRules = { caseSensitive: true, os: 'linux', separator: '/' };
/** The folders one rescan names, as the backend bounds them. */
const MAXIMUM_RESCAN_FOLDERS = 500;
const PAGE_SIZE = 2000;
const PATHS_PER_REQUEST = 256;
const SINGLE_CHILD_DEPTH = 64;

function failure<Value>(code: FileError['code']): FileResult<Value> {
	return { error: { code }, kind: 'error' };
}

function ok<Value>(value: Value): FileResult<Value> {
	return { kind: 'ok', value };
}

function sameRoot(left: FileRoot, right: FileRoot): boolean {
	if (left.state === 'none' || right.state === 'none') return left.state === right.state;
	return left.state === right.state && left.path === right.path;
}

/** How many folders hold a path, up to its filesystem root. */
function pathDepth(path: string, rules: FilePathRules): number {
	let depth = 0;
	for (
		let parent = filePathParent(path, rules);
		parent !== null;
		parent = filePathParent(parent, rules)
	) {
		depth += 1;
	}
	return depth;
}

/** The folders of one rescan: past `maximum`, the deepest give way to the folders that hold them. */
function boundRescan(
	folders: Map<string, string>,
	maximum: number,
	rules: FilePathRules,
): readonly string[] {
	while (folders.size > maximum) {
		const deepest = Math.max(...[...folders.values()].map((folder) => pathDepth(folder, rules)));
		if (deepest === 0) break;
		const lifted = [...folders].filter(([, folder]) => pathDepth(folder, rules) === deepest);
		for (const [key, folder] of lifted) {
			folders.delete(key);
			const parent = filePathParent(folder, rules);
			if (parent !== null) folders.set(filePathKey(parent, rules), parent);
		}
	}
	return [...folders.values()];
}

/**
 * A deterministic File Bar backend for tests: one machine's files and Git, served to any number
 * of Workspace sessions under the backend's rules. Requests answer in order, or wait for `flush`;
 * listing loads a folder, and only loaded folders and opened files reach the root stream; a path
 * outside the root, the consented repositories and the opened files is `outside-scope`; a
 * dropped link releases what the connection held; and an overflow loses a Workspace's root updates
 * until a drain sends one rescan for them, as the backend's outbound queue does.
 *
 * Tests and the website demo drive it; a Server's sessions come from the wire adapters.
 */
export class MemoryFileSessionPort implements FileSessionPort {
	public readonly capabilities: ReadonlySet<FileCapability>;
	public readonly git: MemoryGit;
	public readonly mutations: MemoryMutations;
	/** Tests name no Session, so nothing of a Workspace is kept between runs. */
	public readonly session = null;
	private readonly transfers: MemoryTransfers;
	private readonly admitted: MemoryGrant[] = [];
	private readonly answering: MemoryAnswering;
	/** Consented repositories by comparison key; consent is kept per machine. */
	private readonly consented = new Map<string, string>();
	private readonly files: MemoryFileSystem;
	private readonly listCursors = new Map<string, MemoryListCursor>();
	private readonly machine: string;
	private nextCursor = 1;
	/** The sessions whose root streams overflow, with what they lost. */
	private readonly overflows = new Map<MemorySessionState, MemoryLostUpdates>();
	private readonly pageSize: number;
	private readonly roots = new Map<string, string>();
	private readonly sessions: MemorySessionState[] = [];
	private readonly watches = new Map<string, FileWatchState>();

	public constructor(options: MemoryFileSessionOptions = {}) {
		this.answering = new MemoryAnswering(options.answering ?? 'immediate');
		this.capabilities = new Set(options.capabilities ?? ['files']);
		this.files = new MemoryFileSystem(options.rules ?? LINUX_RULES);
		this.machine = options.machine ?? 'local';
		this.pageSize = options.pageSize ?? PAGE_SIZE;
		this.git = new MemoryGit({
			answering: this.answering,
			pageSize: this.pageSize,
			sessionsOf: (workspaceId) => this.openSessions(workspaceId),
		});
		this.mutations = new MemoryMutations({
			answering: this.answering,
			browsable: (session, path) => this.browsable(session, path),
			editable: this.capabilities.has('files-edit'),
			files: this.files,
			publish: (changes) => this.publish(changes, null),
		});
		this.transfers = new MemoryTransfers({
			answering: this.answering,
			browsable: (session, path) => this.browsable(session, path),
			editable: this.capabilities.has('files-edit'),
			files: this.files,
			publish: (changes) => this.publish(changes, null),
		});
	}

	/** Requests waiting for their answers. */
	public get waiting(): number {
		return this.answering.size;
	}

	/** Gives every waiting answer in request order and returns how many it gave. */
	public flush(): number {
		return this.answering.flush();
	}

	/** The Workspaces with an open session, once for each session, in opening order. */
	public openWorkspaces(): readonly string[] {
		return this.sessions.map((session) => session.workspaceId);
	}

	/** The grants admitted so far, in order. */
	public grants(): readonly MemoryGrant[] {
		return [...this.admitted];
	}

	/** Sets a Workspace's root directory, or none; its streams report the move. */
	public setRoot(workspaceId: string, path: string | null): void {
		if (path === null) this.roots.delete(workspaceId);
		else this.roots.set(workspaceId, path);
		this.publish([], workspaceId);
	}

	/** Reports how fully a Workspace's root is watched. */
	public setWatch(workspaceId: string, watch: FileWatchState): void {
		this.watches.set(workspaceId, watch);
		for (const session of this.openSessions(workspaceId)) {
			const lost = this.overflows.get(session);
			if (lost !== undefined) {
				lost.watch = watch;
				continue;
			}
			for (const stream of session.rootStreams) {
				if (stream.ready) this.sendUpdate(stream, { changes: [], rescan: [], root: null, watch });
			}
		}
	}

	/** Reports that a Workspace dropped changes in these folders, as a watcher overflow does. */
	public rescan(workspaceId: string, folders: readonly string[]): void {
		const rules = this.files.rules;
		for (const session of this.openSessions(workspaceId)) {
			const rescan = folders.filter((folder) => session.loaded.has(filePathKey(folder, rules)));
			if (rescan.length === 0) continue;
			const lost = this.overflows.get(session);
			if (lost !== undefined) {
				for (const folder of rescan) lost.folders.set(filePathKey(folder, rules), folder);
				continue;
			}
			for (const stream of session.rootStreams) {
				if (stream.ready) this.sendUpdate(stream, { changes: [], rescan, root: null, watch: null });
			}
		}
	}

	/**
	 * Overflows a Workspace's root streams, as the backend's outbound queue overflows for a Server
	 * that reads late: until `drain`, every update that would reach them is lost, and the folders of
	 * the lost changes and rescans gather for one rescan.
	 */
	public overflow(workspaceId: string): void {
		for (const session of this.openSessions(workspaceId)) {
			if (!this.overflows.has(session)) {
				this.overflows.set(session, { folders: new Map(), watch: null });
			}
		}
	}

	/**
	 * Ends a Workspace's overflow, as the backend's writer reaching its collapsed place does: each
	 * root stream gets its latest root and watch state, then one rescan. Past `maximumFolders`, the
	 * deepest folders give way to the folders that hold them.
	 */
	public drain(workspaceId: string, maximumFolders = MAXIMUM_RESCAN_FOLDERS): void {
		for (const session of this.openSessions(workspaceId)) {
			const lost = this.overflows.get(session);
			if (lost === undefined) continue;
			this.overflows.delete(session);
			const root = this.rootOf(workspaceId);
			const rescan = boundRescan(lost.folders, maximumFolders, this.files.rules);
			for (const stream of session.rootStreams) {
				if (!stream.ready) continue;
				if (!sameRoot(root, stream.root)) {
					stream.root = root;
					this.sendUpdate(stream, { changes: [], rescan: [], root, watch: null });
				}
				if (lost.watch !== null) {
					this.sendUpdate(stream, { changes: [], rescan: [], root: null, watch: lost.watch });
				}
				if (rescan.length > 0) {
					this.sendUpdate(stream, { changes: [], rescan, root: null, watch: null });
				}
			}
		}
	}

	public writeFile(path: string, content: string | Uint8Array, options?: MemoryFileOptions): void {
		this.publish(this.files.write(path, content, options), null);
	}

	public makeDirectory(path: string): void {
		this.publish(this.files.makeDirectory(path), null);
	}

	public remove(path: string): void {
		this.publish(this.files.remove(path), null);
	}

	/**
	 * Drops the link. Waiting requests and every request until `reconnect` settle
	 * `remote-disconnected`; loaded folders, opened files and cursors are released; streams get a
	 * gap. With `delivered`, the waiting requests ran and only their replies were lost.
	 */
	public disconnect(options: { readonly delivered?: boolean | undefined } = {}): void {
		this.answering.disconnect(options.delivered === true);
		this.listCursors.clear();
		// The gap stands for everything an overflow lost.
		this.overflows.clear();
		for (const session of this.sessions) {
			session.loaded.clear();
			session.granted.clear();
			for (const stream of session.rootStreams) {
				if (stream.ready) stream.listener({ kind: 'gap' });
				stream.ready = false;
			}
		}
		this.git.disconnect(this.sessions);
	}

	/** Restores the link: every stream starts again with a snapshot or summary. */
	public reconnect(): void {
		this.answering.reconnect();
		for (const session of this.sessions) {
			for (const stream of session.rootStreams) this.startRoot(stream, session.workspaceId);
		}
		this.git.reconnect(this.sessions);
	}

	public machineOf(): string {
		return this.machine;
	}

	public folderOf(id: string): string | null {
		return this.roots.get(id) ?? null;
	}

	/** It names no terminals, so every Workspace and terminal it is asked about stays. */
	public has(): boolean {
		return true;
	}

	/** Its Workspaces and terminals never change. */
	public subscribe(): () => void {
		return () => undefined;
	}

	public open(workspaceId: string): FileWorkspaceSession {
		const session: MemorySessionState = {
			closed: false,
			granted: new Set(),
			loaded: new Set(),
			relayStreams: new Set(),
			rootStreams: new Set(),
			summaryStreams: new Set(),
			workspaceId,
		};
		this.sessions.push(session);
		const rules = this.files.rules;
		return {
			capabilities: this.capabilities,
			close: () => this.close(session),
			content: {
				// Only a byte order mark suggests an encoding here.
				guessEncoding: (path, signal) =>
					this.answering.answer(session, signal, () => {
						if (!this.readable(session, path)) return failure('outside-scope');
						const node = this.files.node(path);
						if (node === null) return failure('not-found');
						if (node.kind === 'directory') return failure('is-directory');
						return { kind: 'ok', value: node.bom ? (node.encoding ?? 'utf8') : null };
					}),
				read: (request, signal) => {
					const issued = this.files.node(request.path);
					return this.answering.answer(session, signal, () => {
						if (!this.readable(session, request.path)) return failure('outside-scope');
						if (request.history !== undefined) return failure('not-found');
						const node = this.files.node(request.path);
						if (node === null) return failure('not-found');
						if (node.kind === 'directory') return failure('is-directory');
						const version = issued?.kind === 'file' ? issued : node;
						return readMemoryContent(node, request, memoryVersion(version));
					});
				},
				readHead: (request, signal) =>
					this.answering.answer(session, signal, () => {
						if (!this.readable(session, request.path)) return failure('outside-scope');
						const node = this.files.node(request.path);
						if (node === null) return failure('not-found');
						if (node.kind === 'directory') return failure('is-directory');
						return ok(readMemoryHead(node, request.lines));
					}),
				write: (request, signal) =>
					this.answering.answer(session, signal, () => {
						if (!this.capabilities.has('files-edit')) return failure('invalid-request');
						if (!this.readable(session, request.path)) return failure('outside-scope');
						const node = this.files.node(request.path);
						if (node?.kind === 'directory') return failure('is-directory');
						const { precondition } = request;
						if (node !== null && precondition === 'create') return failure('exists');
						const written = { bom: request.bom, content: request.text, mtimeMs: 0 };
						if (
							node !== null &&
							typeof precondition === 'object' &&
							memoryDigest(node) !== precondition.sha256 &&
							memoryDigest({ ...written, encoding: node.encoding }) !== memoryDigest(node)
						) {
							return failure('content-newer');
						}
						if (node?.readonly === true && request.unlock !== true) return failure('read-only');
						this.writeFile(request.path, request.text, {
							bom: request.bom,
							encoding: request.encoding,
						});
						const saved = this.files.node(request.path);
						if (saved?.kind !== 'file') return failure('failed');
						return ok({
							replaced: 0,
							version: { ...memoryVersion(saved), sha256: memoryDigest(saved) },
						});
					}),
			},
			git: this.git.createPort(session),
			grants: {
				closeRepository: (repository, signal) =>
					this.answering.answer(session, signal, () => {
						this.consented.delete(filePathKey(repository, rules));
						return ok(null);
					}),
				consentRepository: (repository, signal) =>
					this.answering.answer(session, signal, () => {
						if (this.files.node(repository)?.kind !== 'directory') return failure('not-found');
						this.consented.set(filePathKey(repository, rules), repository);
						return ok(null);
					}),
				grant: (path, source, signal) =>
					this.answering.answer(session, signal, () => {
						const node = this.files.node(path);
						// A Save As destination need not exist yet: it is admitted all the same, with no entry.
						if (node === null && source !== 'save-as') return failure('not-found');
						if (node?.kind === 'directory') return failure('is-directory');
						session.granted.add(filePathKey(path, rules));
						this.admitted.push({ path, source, workspaceId });
						return ok(node === null ? null : this.files.entry(node));
					}),
				ungrant: (paths) => {
					for (const path of paths) session.granted.delete(filePathKey(path, rules));
				},
			},
			// Nothing is recorded, so no file has history.
			history: {
				delete: (_request, signal) => this.answering.answer(session, signal, () => ok(null)),
				files: (signal) => this.answering.answer(session, signal, () => ok([])),
				list: (_path, signal) => this.answering.answer(session, signal, () => ok([])),
				locate: (_request, signal) =>
					this.answering.answer(session, signal, () => failure('not-found')),
				rename: (_request, signal) =>
					this.answering.answer(session, signal, () => failure('not-found')),
				restore: (_request, signal) =>
					this.answering.answer(session, signal, () => failure('not-found')),
				subscribe: () => () => undefined,
			},
			machine: this.machine,
			mutations: this.mutations.createPort(session),
			transfers: this.transfers.createPort(session),
			remote: false,
			// It names no terminals, as it lists no `files-terminal`.
			terminal: null,
			search: {
				list: (query) => {
					let closed = false;
					return {
						close: () => {
							closed = true;
						},
						find: (text, maximum, signal) =>
							this.answering.answer(session, signal, () => {
								if (closed) return failure('cancelled');
								if (!this.capabilities.has('files-search')) return failure('invalid-request');
								return ok(this.find(query.folders, text, maximum));
							}),
						named: (type, glob, maximum, signal) =>
							this.answering.answer(session, signal, () => {
								if (closed) return failure('cancelled');
								if (!this.capabilities.has('files-search')) return failure('invalid-request');
								return ok(this.named(query.folders, type, glob, maximum));
							}),
					};
				},
				statTyped: (path, signal) =>
					this.answering.answer(session, signal, () => {
						if (!this.capabilities.has('files-search')) return failure('invalid-request');
						const node = this.files.node(path);
						return ok<FileStatItem>(
							node === null
								? { error: { code: 'not-found' }, kind: 'error', path }
								: { entry: this.files.entry(node), kind: 'entry', path },
						);
					}),
				// Each file found answers as a batch of its own, so a test that holds answers sees them
				// arrive one by one.
				text: async (query, onFiles, signal) => {
					const found = await this.answering.answer(session, signal, () => {
						if (!this.capabilities.has('files-search')) {
							return failure<MemoryTextFound>('invalid-request');
						}
						const searched = searchMemoryText(this.files, query);
						return searched === null ? failure<MemoryTextFound>('invalid-regex') : ok(searched);
					});
					if (found.kind === 'error') return found;
					for (const file of found.value.files) {
						const batch = await this.answering.answer(session, signal, () => ok(file));
						if (batch.kind === 'error') return batch;
						onFiles([batch.value]);
					}
					return this.answering.answer(session, signal, () =>
						ok<FileTextSearchEnd>({
							limitHit: found.value.limitHit,
							omittedLongLines: 0,
							symlinkLoops: [],
						}),
					);
				},
			},
			subscribe: (listener) => this.subscribeRoot(session, listener),
			// A picker starts at the machine's root, which is its home too, and lists a folder in one page.
			pickers: {
				open: (signal) =>
					this.answering.answer(session, signal, () => {
						if (!this.capabilities.has('files-edit')) return failure('invalid-request');
						const root = rules.os === 'windows' ? 'C:\\' : '/';
						let closed = false;
						return ok({
							close: () => {
								closed = true;
							},
							home: root,
							list: (path: string, _cursor: string | null, listing: AbortSignal) =>
								this.answering.answer(session, listing, () => {
									if (closed) return failure('cancelled');
									const node = this.files.node(path);
									if (node === null) return failure('not-found');
									if (node.kind !== 'directory') return failure('not-directory');
									const children = this.files.children(path);
									return ok({
										cursor: null,
										entries: children.map((child) => this.files.entry(child)),
									});
								}),
							roots: [root],
						});
					}),
			},
			tree: {
				list: (request, signal) =>
					this.answering.answer(session, signal, () => this.list(session, request)),
				release: (paths) => {
					for (const path of paths) session.loaded.delete(filePathKey(path, rules));
				},
				rewatch: (signal) =>
					this.answering.answer(session, signal, () => {
						this.setWatch(workspaceId, 'full');
						return ok(null);
					}),
				stat: (paths, signal) =>
					this.answering.answer(session, signal, () =>
						paths.length > PATHS_PER_REQUEST
							? failure('invalid-request')
							: ok(paths.map((path) => this.stat(session, path))),
					),
				statTerminalLink: (paths, signal) =>
					this.answering.answer(session, signal, () =>
						paths.length > TERMINAL_LINK_PLACES
							? failure('invalid-request')
							: ok(paths.map((path) => this.statAnywhere(path))),
					),
			},
			workspaceId,
		};
	}

	private close(session: MemorySessionState): void {
		if (session.closed) return;
		session.closed = true;
		this.answering.cancel(session);
		this.sessions.splice(this.sessions.indexOf(session), 1);
		this.overflows.delete(session);
		for (const [cursor, position] of this.listCursors) {
			if (position.session === session) this.listCursors.delete(cursor);
		}
		this.git.release(session);
		session.granted.clear();
		session.loaded.clear();
		session.relayStreams.clear();
		session.rootStreams.clear();
		session.summaryStreams.clear();
	}

	private subscribeRoot(
		session: MemorySessionState,
		listener: (event: FileRootEvent) => void,
	): () => void {
		if (session.closed) return () => undefined;
		const stream: MemoryRootStream = {
			listener,
			ready: false,
			root: { state: 'none' },
			sequence: 0,
		};
		session.rootStreams.add(stream);
		queueMicrotask(() => {
			if (!session.closed && session.rootStreams.has(stream) && this.answering.connected) {
				this.startRoot(stream, session.workspaceId);
			}
		});
		return () => {
			session.rootStreams.delete(stream);
		};
	}

	/** Sends a stream's snapshot, then its watch state when the root is not fully watched. */
	private startRoot(stream: MemoryRootStream, workspaceId: string): void {
		if (stream.ready) return;
		stream.ready = true;
		stream.sequence += 1;
		stream.root = this.rootOf(workspaceId);
		stream.listener({
			kind: 'snapshot',
			root: stream.root,
			rules: this.files.rules,
			sequence: stream.sequence,
		});
		const watch = this.watches.get(workspaceId) ?? 'full';
		if (watch !== 'full') this.sendUpdate(stream, { changes: [], rescan: [], root: null, watch });
	}

	private list(
		session: MemorySessionState,
		request: Parameters<FileWorkspaceSession['tree']['list']>[0],
	): FileResult<FileListPage> {
		const rules = this.files.rules;
		let offset = 0;
		if (request.cursor !== undefined) {
			const continued = this.listCursors.get(request.cursor);
			if (
				continued?.session !== session ||
				filePathKey(continued.path, rules) !== filePathKey(request.path, rules)
			) {
				return failure('invalid-request');
			}
			this.listCursors.delete(request.cursor);
			offset = continued.offset;
		}
		if (!this.browsable(session, request.path)) return failure('outside-scope');
		const node = this.files.node(request.path);
		if (node === null) return failure('not-found');
		if (node.kind !== 'directory') return failure('not-directory');
		session.loaded.add(filePathKey(request.path, rules));
		const children = this.files.children(request.path);
		const end = offset + this.pageSize;
		const { ignoreRoot } = request;
		const entries = children.slice(offset, end).map((child) => this.files.entry(child, ignoreRoot));
		let cursor: string | null = null;
		if (end < children.length) {
			cursor = `list-${this.nextCursor}`;
			this.nextCursor += 1;
			this.listCursors.set(cursor, { offset: end, path: request.path, session });
		}
		const descendants =
			request.singleChild === true && offset === 0
				? this.singleChildChain(session, request, children)
				: [];
		return ok({ cursor, descendants, entries });
	}

	/** Lists, and so loads, each folder of the single-child chain below a folder. */
	private singleChildChain(
		session: MemorySessionState,
		{ ignoreRoot, path }: Parameters<FileWorkspaceSession['tree']['list']>[0],
		children: readonly MemoryNode[],
	): FileListing[] {
		const rules = this.files.rules;
		const chain: FileListing[] = [];
		let folder = path;
		let current = children;
		for (let depth = 0; depth < SINGLE_CHILD_DEPTH; depth += 1) {
			const only = current.length === 1 ? current[0] : undefined;
			if (only?.kind !== 'directory') break;
			folder = filePathChild(folder, this.files.entry(only).name, rules);
			current = this.files.children(folder);
			session.loaded.add(filePathKey(folder, rules));
			const entries = current.map((child) => this.files.entry(child, ignoreRoot));
			chain.push({ entries, path: folder });
		}
		return chain;
	}

	/**
	 * The files under `folders` whose relative path holds the query's characters in order, ignoring
	 * case and spaces, as the backend's list keeps them before it scores; each scores 1 here, for the
	 * Client scores them again.
	 */
	private find(folders: readonly string[], query: string, maximum: number): FileFindResult {
		const rules = this.files.rules;
		const wanted = query.replaceAll(/\s/gu, '').toLowerCase();
		const found: FileFindResult['results'][number][] = [];
		for (const folder of folders) {
			for (const node of this.files.within(folder)) {
				if (node.kind !== 'file') continue;
				const relative = node.path.slice(folder.length + 1).toLowerCase();
				let index = 0;
				for (const character of relative) {
					if (index < wanted.length && character === wanted[index]) index += 1;
				}
				if (index < wanted.length) continue;
				found.push({ descriptionMatches: [], labelMatches: [], path: node.path, score: 1 });
			}
		}
		found.sort((one, other) =>
			filePathKey(one.path, rules).localeCompare(filePathKey(other.path, rules)),
		);
		return {
			limitHit: found.length > maximum,
			results: wanted === '' ? [] : found.slice(0, maximum),
			truncated: false,
		};
	}

	/**
	 * The files, or the directories above files, below `folders` whose names `glob` matches without
	 * case: its stars match anything and its other characters themselves.
	 */
	private named(
		folders: readonly string[],
		type: 'directory' | 'file',
		glob: string,
		maximum: number,
	): FileNamesResult {
		const literal = glob.replaceAll(/[$()+.?[\\\]^{|}]/gu, '\\$&');
		const expression = new RegExp(`^${literal.replaceAll('*', '.*')}$`, 'iu');
		const paths: string[] = [];
		for (const folder of folders) {
			for (const node of this.files.within(folder)) {
				if (node.kind !== type || !expression.test(this.files.entry(node).name)) continue;
				const below = node.kind === 'file' ? [node] : [...this.files.within(node.path)];
				if (below.some((each) => each.kind === 'file')) paths.push(node.path);
			}
		}
		return {
			limitHit: paths.length > maximum,
			paths: paths.slice(0, maximum),
			truncated: false,
		};
	}

	private stat(session: MemorySessionState, path: string): FileStatItem {
		if (!this.readable(session, path))
			return { error: { code: 'outside-scope' }, kind: 'error', path };
		return this.statAnywhere(path);
	}

	/** A path's entry wherever it lies, as a terminal link's places are stated. */
	private statAnywhere(path: string): FileStatItem {
		const node = this.files.node(path);
		if (node === null) return { error: { code: 'not-found' }, kind: 'error', path };
		return { entry: this.files.entry(node), kind: 'entry', path };
	}

	/** Whether a path lies inside the root or a consented repository. */
	private browsable(session: MemorySessionState, path: string): boolean {
		const rules = this.files.rules;
		const root = this.roots.get(session.workspaceId);
		if (root !== undefined && isFilePathWithin(path, root, rules)) return true;
		for (const repository of this.consented.values()) {
			if (isFilePathWithin(path, repository, rules)) return true;
		}
		return false;
	}

	/** Whether a path can be read: browsable, or an opened file. */
	private readable(session: MemorySessionState, path: string): boolean {
		return (
			session.granted.has(filePathKey(path, this.files.rules)) || this.browsable(session, path)
		);
	}

	private rootOf(workspaceId: string): FileRoot {
		const path = this.roots.get(workspaceId);
		if (path === undefined) return { state: 'none' };
		return { path, state: this.files.node(path)?.kind === 'directory' ? 'present' : 'missing' };
	}

	/**
	 * Sends each session the changes that reach it: those in its loaded folders and to its opened
	 * files, without the contents of a deleted folder, as VS Code coalesces them. A stream whose
	 * root moved also gets the new root; `workspaceId` limits the update to one Workspace.
	 */
	private publish(changes: readonly FileChange[], workspaceId: string | null): void {
		const rules = this.files.rules;
		for (const session of this.sessions) {
			if (workspaceId !== null && session.workspaceId !== workspaceId) continue;
			const reaching = changes.filter((change) => {
				if (session.granted.has(filePathKey(change.path, rules))) return true;
				const parent = filePathParent(change.path, rules);
				return parent !== null && session.loaded.has(filePathKey(parent, rules));
			});
			const deletedFolders = reaching.filter(
				(change) => change.type === 'deleted' && change.directory,
			);
			const coalesced = reaching.filter(
				(change) =>
					!deletedFolders.some(
						(folder) => folder !== change && isFilePathWithin(change.path, folder.path, rules),
					),
			);
			const lost = this.overflows.get(session);
			if (lost !== undefined) {
				// A root move waits for the drain, which compares each stream's root.
				for (const change of coalesced) {
					const folder = filePathParent(change.path, rules) ?? change.path;
					lost.folders.set(filePathKey(folder, rules), folder);
				}
				continue;
			}
			const root = this.rootOf(session.workspaceId);
			for (const stream of session.rootStreams) {
				if (!stream.ready) continue;
				const moved = !sameRoot(root, stream.root);
				if (coalesced.length === 0 && !moved) continue;
				stream.root = root;
				this.sendUpdate(stream, {
					changes: coalesced,
					rescan: [],
					root: moved ? root : null,
					watch: null,
				});
			}
		}
	}

	private sendUpdate(
		stream: MemoryRootStream,
		update: Omit<FileRootUpdate, 'kind' | 'sequence'>,
	): void {
		stream.sequence += 1;
		stream.listener({ ...update, kind: 'update', sequence: stream.sequence });
	}

	private openSessions(workspaceId: string): readonly MemorySessionState[] {
		return this.sessions.filter((session) => session.workspaceId === workspaceId);
	}
}
