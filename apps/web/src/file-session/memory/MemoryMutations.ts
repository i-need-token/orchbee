import type { FileError, FileResult } from '../file-error';
import type { FileDeleted, FileMutationPort, FileTransferItem } from '../file-mutation-port';
import { filePathChild, filePathName, filePathParent, isFilePathWithin } from '../file-paths';
import type { FileChange } from '../file-session-port';
import { filePathKey } from '../filePathKey';
import type { MemoryAnswering } from './MemoryAnswering';
import { memoryContentSize } from './memory-content';
import type { MemoryFileSystem, MemoryNode } from './MemoryFileSystem';
import type { MemorySessionState } from './memory-session-state';

interface MemoryMutationsOptions {
	readonly answering: MemoryAnswering;
	/** Whether a path lies inside the session's root or a consented repository. */
	readonly browsable: (session: MemorySessionState, path: string) => boolean;
	readonly editable: boolean;
	readonly files: MemoryFileSystem;
	readonly publish: (changes: readonly FileChange[]) => void;
}

type PathItems = readonly { readonly error: FileError | null; readonly path: string }[];

/** The largest file whose content a capturing deletion keeps, as the backend and VS Code keep it. */
const CAPTURED_FILE_BYTES = 5_000_000;

function failure<Value>(code: FileError['code']): FileResult<Value> {
	return { error: { code }, kind: 'error' };
}

function ok<Value>(value: Value): FileResult<Value> {
	return { kind: 'ok', value };
}

/** VS Code's simple incremental naming: "name copy", then "name copy 2", and so on. */
function incrementedName(name: string, directory: boolean): string {
	const dot = directory ? -1 : name.lastIndexOf('.');
	const prefix = dot > 0 ? name.slice(0, dot) : name;
	const extension = dot > 0 ? name.slice(dot) : '';
	const numbered = /^(.+ copy)(?: (\d+))?$/u.exec(prefix);
	if (numbered === null) return `${prefix} copy${extension}`;
	const number = numbered[2] === undefined ? 1 : Number.parseInt(numbered[2], 10);
	return `${numbered[1] ?? prefix} ${number + 1}${extension}`;
}

/**
 * The in-memory machine's file mutations, under the backend's rules: the root's boundary, `exists`
 * where something stands, a rename to the same key that respells, a move into the item itself that
 * is refused, and deletions whose captures a restore recreates until they are dropped.
 */
export class MemoryMutations {
	private readonly answering: MemoryAnswering;
	private readonly browsable: (session: MemorySessionState, path: string) => boolean;
	private readonly editable: boolean;
	private readonly files: MemoryFileSystem;
	private nextStash = 1;
	private readonly publish: (changes: readonly FileChange[]) => void;
	/** What each captured deletion keeps, by stash: its folders and its small files, in its order. */
	private readonly stashes = new Map<string, readonly MemoryNode[]>();
	/** Deletions to the trash fail as `trash-unavailable`, as on a drive without one. */
	public trashUnavailable = false;

	public constructor(options: MemoryMutationsOptions) {
		this.answering = options.answering;
		this.browsable = options.browsable;
		this.editable = options.editable;
		this.files = options.files;
		this.publish = options.publish;
	}

	/** Forgets every capture, as the backend drops them past its bound. */
	public dropStashes(): void {
		this.stashes.clear();
	}

	public createPort(session: MemorySessionState): FileMutationPort {
		const { rules } = this.files;
		const inScope = (path: string): boolean => this.browsable(session, path);
		return {
			clipboard: () => Promise.resolve(ok(null)),
			create: (request, signal) =>
				this.answering.answer(session, signal, () => {
					if (!this.editable) return failure('invalid-request');
					if (!inScope(request.path)) return failure('outside-scope');
					if (this.files.node(request.path) !== null) return failure('exists');
					this.publish(
						request.type === 'file'
							? this.files.write(request.path, '')
							: this.files.makeDirectory(request.path),
					);
					return this.entryAt(request.path);
				}),
			delete: (request, signal) =>
				this.answering.answer(session, signal, (): FileResult<FileDeleted> => {
					if (!this.editable) return failure('invalid-request');
					if (request.mode === 'trash' && this.trashUnavailable) {
						return failure('trash-unavailable');
					}
					const captured: MemoryNode[] = [];
					const items = request.paths.map((path): PathItems[number] => {
						if (!inScope(path)) return { error: { code: 'outside-scope' }, path };
						const node = this.files.node(path);
						if (node === null) return { error: { code: 'not-found' }, path };
						// A folder comes back empty, and a larger file does not come back.
						if (node.kind === 'directory' || memoryContentSize(node) <= CAPTURED_FILE_BYTES) {
							captured.push(node);
						}
						this.publish(this.files.remove(path));
						return { error: null, path };
					});
					let stash: string | null = null;
					if (request.capture && captured.length > 0) {
						stash = this.nextStash.toString(16).padStart(32, '0');
						this.nextStash += 1;
						this.stashes.set(stash, captured);
					}
					return ok({ items, stash });
				}),
			rename: (request, signal) =>
				this.answering.answer(session, signal, () => {
					if (!this.editable) return failure('invalid-request');
					if (!inScope(request.from) || !inScope(request.to)) return failure('outside-scope');
					if (this.files.node(request.from) === null) return failure('not-found');
					const respelling = filePathKey(request.from, rules) === filePathKey(request.to, rules);
					if (!respelling) {
						if (isFilePathWithin(request.to, request.from, rules)) {
							return failure('invalid-request');
						}
						if (this.files.node(request.to) !== null) return failure('exists');
					}
					this.publish(this.files.transfer(request.from, request.to, 'move'));
					return this.entryAt(request.to);
				}),
			restore: (request, signal) =>
				this.answering.answer(session, signal, (): FileResult<PathItems> => {
					if (!this.editable) return failure('invalid-request');
					const captured = this.stashes.get(request.stash);
					if (captured === undefined) return failure('undo-expired');
					this.stashes.delete(request.stash);
					// Folders first, which may stand again, then the files, which must not.
					const errors = new Map<MemoryNode, FileError>();
					for (const node of captured) {
						if (node.kind !== 'directory') continue;
						const standing = this.files.node(node.path);
						if (standing?.kind === 'file') errors.set(node, { code: 'exists' });
						else if (standing === null) this.publish(this.files.makeDirectory(node.path));
					}
					for (const node of captured) {
						if (node.kind !== 'file') continue;
						if (this.files.node(node.path) === null) this.publish(this.files.restore([node]));
						else errors.set(node, { code: 'exists' });
					}
					return ok(captured.map((node) => ({ error: errors.get(node) ?? null, path: node.path })));
				}),
			transfer: (request, signal) =>
				this.answering.answer(session, signal, (): FileResult<readonly FileTransferItem[]> => {
					if (!this.editable) return failure('invalid-request');
					const target = this.files.node(request.targetDirectory);
					if (target?.kind !== 'directory') return failure('not-found');
					return ok(
						request.sources.map((source): FileTransferItem => {
							const node = this.files.node(source);
							if (!inScope(source) || node === null) {
								return { error: { code: 'not-found' }, path: null, source };
							}
							if (isFilePathWithin(request.targetDirectory, source, rules)) {
								return { error: { code: 'invalid-request' }, path: null, source };
							}
							let name = filePathName(node.path, rules);
							let path = filePathChild(request.targetDirectory, name, rules);
							const sameParent =
								filePathParent(node.path, rules) !== null &&
								filePathKey(filePathParent(node.path, rules) ?? '', rules) ===
									filePathKey(request.targetDirectory, rules);
							if (request.kind === 'move' && sameParent) return { error: null, path, source };
							if (request.conflict === 'replace' || request.conflict === 'merge') {
								// Replacing what holds the source would take the source with it.
								if (isFilePathWithin(node.path, path, rules)) {
									return { error: { code: 'invalid-request' }, path: null, source };
								}
								this.overwrite(node, path, request.kind, request.conflict === 'merge');
								return { error: null, path, source };
							}
							while (this.files.node(path) !== null) {
								if (request.conflict === 'fail') {
									return { error: { code: 'exists' }, path: null, source };
								}
								name = incrementedName(name, node.kind === 'directory');
								path = filePathChild(request.targetDirectory, name, rules);
							}
							this.publish(this.files.transfer(source, path, request.kind));
							return { error: null, path, source };
						}),
					);
				}),
		};
	}

	/** Puts an item where another may stand, whose place it takes; a merge keeps a folder's others. */
	private overwrite(node: MemoryNode, to: string, kind: 'copy' | 'move', merge: boolean): void {
		const { rules } = this.files;
		const standing = this.files.node(to);
		if (merge && node.kind === 'directory' && standing?.kind === 'directory') {
			for (const child of this.files.children(node.path)) {
				const target = filePathChild(to, filePathName(child.path, rules), rules);
				this.overwrite(child, target, kind, true);
			}
			if (kind === 'move') this.publish(this.files.remove(node.path));
			return;
		}
		if (standing !== null) this.publish(this.files.remove(to));
		this.publish(this.files.transfer(node.path, to, kind));
	}

	private entryAt(path: string): FileResult<ReturnType<MemoryFileSystem['entry']>> {
		const node = this.files.node(path);
		return node === null ? failure('failed') : ok(this.files.entry(node));
	}
}
