import { z } from 'zod';

/**
 * Whose Workspaces a Client's file sessions serve: this computer's Session, by its name in lower case,
 * as letter case does not tell Sessions apart, and the machine that holds them, `local` for this
 * computer. Workspace ids count up within one Session of one machine.
 */
export interface FileSessionScope {
	readonly machine: string;
	readonly session: string;
}

/**
 * Device-local storage for what the File Bar remembers of Workspaces between runs, with the scope that
 * tells their ids from another Session's or machine's.
 */
export interface FileRecordStorage extends Pick<Storage, 'getItem' | 'setItem'> {
	readonly scope: FileSessionScope;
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

/** The entry's name for a Workspace of the storage's scope. */
export function fileRecordWorkspace(
	{ scope }: FileRecordStorage,
	workspaceId: string,
): FileRecordWorkspace {
	return { machine: scope.machine, session: scope.session, workspaceId };
}

/** Whether an entry is of that Workspace of the storage's scope. */
export function isFileRecordOf(
	{ scope }: FileRecordStorage,
	workspaceId: string,
	entry: FileRecordWorkspace,
): boolean {
	return (
		entry.workspaceId === workspaceId &&
		entry.machine === scope.machine &&
		entry.session === scope.session
	);
}
