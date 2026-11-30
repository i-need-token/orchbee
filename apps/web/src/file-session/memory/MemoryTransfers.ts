import type { FileError, FileResult } from '../file-error';
import { filePathChild, filePathName } from '../file-paths';
import type { FileChange } from '../file-session-port';
import type { FileImportItem, FileImportOutcome, FileTransferPort } from '../file-transfer-port';
import { incrementedName } from './incrementedName';
import type { MemoryAnswering } from './MemoryAnswering';
import type { MemoryFileSystem } from './MemoryFileSystem';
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
 * The in-memory machine's imports, under the backend's rules: items in their order, an item in a
 * folder that failed failing as it did, and each item's conflict rule at what stands there.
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
