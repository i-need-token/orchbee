import { z } from 'zod';

/**
 * Whose Workspace a Client's file session serves: this computer's Session, by its name in lower case,
 * as letter case does not tell Sessions apart, and the machine that holds the Workspace's files now,
 * `local` for this computer. Workspace ids are unique within one Session, and paths name files on
 * one machine.
 */
interface FileSessionScope {
	readonly machine: string;
	readonly session: string;
}

/**
 * Device-local storage for what the File Bar remembers of Workspaces between runs, with each
 * Workspace's scope, which tells its entries from another Session's and from those of its files on
 * another machine.
 */
export interface FileRecordStorage extends Pick<Storage, 'getItem' | 'setItem'> {
	scopeOf(workspaceId: string): FileSessionScope;
}

/** How a record's entry names its Workspace. */
export const FILE_RECORD_WORKSPACE_SHAPE = {
	machine: z.string().regex(/^(?:local|[0-9a-f]{32})$/u),
	session: z.string().regex(/^[a-z0-9._-]{1,64}$/u),
	workspaceId: z.string().regex(/^[0-9a-f]{32}$/u),
};

interface FileRecordWorkspace extends FileSessionScope {
	readonly workspaceId: string;
}

/** The entry's name for a Workspace, with the files it has where they are now. */
export function fileRecordWorkspace(
	storage: FileRecordStorage,
	workspaceId: string,
): FileRecordWorkspace {
	const { machine, session } = storage.scopeOf(workspaceId);
	return { machine, session, workspaceId };
}

/** Whether an entry is of that Workspace, with the files it has where they are now. */
export function isFileRecordOf(
	storage: FileRecordStorage,
	workspaceId: string,
	entry: FileRecordWorkspace,
): boolean {
	const { machine, session } = storage.scopeOf(workspaceId);
	return (
		entry.workspaceId === workspaceId && entry.machine === machine && entry.session === session
	);
}

/** Whether an entry is of that Workspace on any machine, as a Workspace that is gone drops them all. */
export function isFileRecordOfWorkspace(
	storage: FileRecordStorage,
	workspaceId: string,
	entry: FileRecordWorkspace,
): boolean {
	return (
		entry.workspaceId === workspaceId && entry.session === storage.scopeOf(workspaceId).session
	);
}
