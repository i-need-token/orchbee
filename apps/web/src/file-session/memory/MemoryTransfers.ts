import type { FileError, FileResult } from '../file-error';
import { filePathChild, filePathName, filePathParent } from '../file-paths';
import type { FileChange } from '../file-session-port';
import type {
	FileExportTarget,
	FileImportItem,
	FileImportOutcome,
	FileTransferPort,
} from '../file-transfer-port';
import { incrementedName } from './incrementedName';
import type { MemoryAnswering } from './MemoryAnswering';
import { memoryContentBytes } from './memory-content';
import type { MemoryFileSystem, MemoryNode } from './MemoryFileSystem';
import type { MemorySessionState } from './memory-session-state';

interface MemoryTransfersOptions {
	readonly answering: MemoryAnswering;
	/** Whether a path lies inside the session's root or a consented repository. */
	readonly browsable: (session: MemorySessionState, path: string) => boolean;
	readonly editable: boolean;
	readonly files: MemoryFileSystem;
	readonly publish: (changes: readonly FileChange[]) => void;
}

type Folders = Map<string, FileResult<string>>;

function failure<Value>(code: FileError['code']): FileResult<Value> {
	return { error: { code }, kind: 'error' };
}

/**
 * The in-memory machine's imports and exports, under the backend's rules: an import takes items in
 * their order, an item in a folder that failed failing as it did, and each item's conflict rule at
 * what stands there; an export reads each file as it is once its turn comes.
 */
export class MemoryTransfers {
	private readonly answering: MemoryAnswering;
	private readonly browsable: (session: MemorySessionState, path: string) => boolean;
	private readonly editable: boolean;
	private readonly files: MemoryFileSystem;
	private readonly publish: (changes: readonly FileChange[]) => void;

	public constructor(options: MemoryTransfersOptions) {
		this.answering = options.answering;
		this.browsable = options.browsable;
		this.editable = options.editable;
		this.files = options.files;
		this.publish = options.publish;
	}

	public createPort(session: MemorySessionState): FileTransferPort {
		return {
			export: async ({ leftOut, path, target }, signal) => {
				const listed = await this.answering.answer(session, signal, () => {
					if (!this.editable) return failure<readonly MemoryNode[]>('invalid-request');
					if (!this.browsable(session, path))
						return failure<readonly MemoryNode[]>('outside-scope');
					const nodes = this.files.within(path);
					return nodes.length === 0
						? failure<readonly MemoryNode[]>('not-found')
						: { kind: 'ok', value: nodes };
				});
				if (listed.kind === 'error') return listed;
				const failed = new Set<string>();
				for (const { kind, path: each } of listed.value) {
					const names = this.namesBelow(path, each);
					if (names.some((_name, index) => failed.has(names.slice(0, index).join('/')))) continue;
					const error =
						kind === 'directory'
							? await target.folder(names)
							: await this.hand(session, each, names, target, signal);
					if (error === null) continue;
					const ends = error.code === 'cancelled' || error.code === 'remote-disconnected';
					if (ends || names.length === 0) return { error, kind: 'error' };
					if (kind === 'directory') failed.add(names.join('/'));
					leftOut(names.at(-1) ?? '', error);
				}
				return { kind: 'ok', value: null };
			},
			import: async ({ items, settled, targetDirectory }, signal) => {
				/** Where each declared folder stands below the target, or why it does not. */
				const folders: Folders = new Map();
				for await (const item of items) {
					if (signal.aborted) return failure('cancelled');
					const content = await read(item);
					if (signal.aborted) return failure('cancelled');
					if (content === 'unreadable') {
						settled({ item, kind: 'unreadable' });
						continue;
					}
					const result = await this.answering.answer(session, signal, () => {
						if (!this.editable) return failure<string>('invalid-request');
						if (!this.browsable(session, targetDirectory)) return failure<string>('outside-scope');
						return this.take(item, content, targetDirectory, folders);
					});
					if (item.content === null) folders.set(item.path, result);
					if (result.kind === 'error') {
						const { code } = result.error;
						if (code === 'cancelled' || code === 'remote-disconnected') return result;
					}
					settled(outcomeOf(item, result));
				}
				return { kind: 'ok', value: null };
			},
		};
	}

	/** Reads one file into an export's target; null once the target holds it, or why it does not. */
	private async hand(
		session: MemorySessionState,
		path: string,
		names: readonly string[],
		target: FileExportTarget,
		signal: AbortSignal,
	): Promise<FileError | null> {
		const content = await this.answering.answer(session, signal, (): FileResult<Uint8Array> => {
			const node = this.files.node(path);
			return node?.kind === 'file'
				? { kind: 'ok', value: memoryContentBytes(node) }
				: failure('not-found');
		});
		if (content.kind === 'error') return content.error;
		const file = await target.file(names);
		if (file.kind === 'error') return file.error;
		const error = await file.value.write(content.value);
		if (error === null) return file.value.close();
		file.value.drop();
		return error;
	}

	/** The names of a path below the item it lies in. */
	private namesBelow(item: string, path: string): readonly string[] {
		const names: string[] = [];
		const top = this.files.node(item)?.path ?? item;
		for (let each = path; each !== top; each = filePathParent(each, this.files.rules) ?? top) {
			names.unshift(filePathName(each, this.files.rules));
		}
		return names;
	}

	/** Puts one item in its place by its conflict rule, and answers its path below the target. */
	private take(
		item: FileImportItem,
		content: Uint8Array | null,
		targetDirectory: string,
		folders: Folders,
	): FileResult<string> {
		const names = item.path.split('/');
		let name = names.pop() ?? item.path;
		const declared = names.join('/');
		const below = names.length === 0 ? null : (folders.get(declared) ?? failure('invalid-request'));
		if (below?.kind === 'error') return below;
		const folder = (below?.value.split('/') ?? []).reduce(
			(path, each) => filePathChild(path, each, this.files.rules),
			targetDirectory,
		);
		if (this.files.node(folder)?.kind !== 'directory') return failure('not-found');
		let path = filePathChild(folder, name, this.files.rules);
		let standing = this.files.node(path);
		while (standing !== null) {
			if (item.conflict === 'fail') return failure('exists');
			if (item.conflict === 'increment') {
				name = incrementedName(name, content === null);
				path = filePathChild(folder, name, this.files.rules);
				standing = this.files.node(path);
				continue;
			}
			const merges = item.conflict === 'merge' && content === null && standing.kind === 'directory';
			if (!merges) this.publish(this.files.remove(path));
			break;
		}
		this.publish(
			content === null ? this.files.makeDirectory(path) : this.files.write(path, content),
		);
		name = filePathName(this.files.node(path)?.path ?? path, this.files.rules);
		return { kind: 'ok', value: below === null ? name : `${below.value}/${name}` };
	}
}

async function read({ content }: FileImportItem): Promise<Uint8Array | 'unreadable' | null> {
	if (content === null) return null;
	try {
		return new Uint8Array(await content.arrayBuffer());
	} catch {
		return 'unreadable';
	}
}

function outcomeOf(item: FileImportItem, result: FileResult<string>): FileImportOutcome {
	return result.kind === 'error'
		? { error: result.error, item, kind: 'failed' }
		: { item, kind: 'imported', path: result.value };
}
