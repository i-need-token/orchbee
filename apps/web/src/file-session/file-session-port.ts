import type { FileContentPort } from './file-content-port';
import type { FileGrantPort } from './file-grant-port';
import type { FileMutationPort } from './file-mutation-port';
import type { FilePickerPort } from './file-picker-port';
import type { FilePathRules } from './file-resource';
import type { FileSearchPort } from './file-search-port';
import type { FileTransferPort } from './file-transfer-port';
import type { FileTreePort } from './file-tree-port';
import type { GitPort } from './git-port';
import type { LocalHistoryPort } from './local-history-port';

/**
 * The File Bar capabilities a machine's Server negotiated, one per batch; `files-terminal` lets a
 * session show one terminal's files in place of its Workspace's.
 */
export type FileCapability =
	| 'files'
	| 'files-edit'
	| 'files-graph'
	| 'files-history'
	| 'files-line-counts'
	| 'files-search'
	| 'files-terminal';

/** The Workspace's root: its current directory, which a missing directory keeps until it returns. */
export type FileRoot =
	| { readonly path: string; readonly state: 'missing' | 'present' }
	| { readonly state: 'none' };

/** How fully the root is watched: degraded watches loaded folders only; stopped watches nothing. */
export type FileWatchState = 'degraded' | 'full' | 'stopped';

/** One coalesced change to a loaded folder or an opened file. */
export interface FileChange {
	readonly directory: boolean;
	readonly path: string;
	readonly type: 'added' | 'changed' | 'deleted';
}

/** One record of the Workspace's root stream, in sequence order. */
export type FileRootEvent =
	/**
	 * Records were lost, as across a reconnect: the Client lists its loaded folders again, and a
	 * snapshot follows a reconnect.
	 */
	| { readonly kind: 'gap' }
	| {
			readonly kind: 'snapshot';
			readonly root: FileRoot;
			readonly rules: FilePathRules;
			readonly sequence: number;
	  }
	| {
			readonly changes: readonly FileChange[];
			readonly kind: 'update';
			/**
			 * Folders at or below which changes were dropped, as an overflow drops them, and opened
			 * files whose changes were: the Client lists again every folder it loaded at or below
			 * each, and reads again each file it opened at or below one.
			 */
			readonly rescan: readonly string[];
			/** The root's new value, when it moved or appeared or went missing. */
			readonly root: FileRoot | null;
			readonly sequence: number;
			readonly watch: FileWatchState | null;
	  };

/**
 * One Workspace's file session in this Client. Every request in it names that Workspace; files
 * and Git run on the machine that holds its Directory.
 */
export interface FileWorkspaceSession {
	readonly capabilities: ReadonlySet<FileCapability>;
	readonly content: FileContentPort;
	readonly git: GitPort;
	readonly grants: FileGrantPort;
	/** The versions Local History keeps of the Workspace's files; only with `files-history`. */
	readonly history: LocalHistoryPort;
	/**
	 * The machine that holds the Workspace's Directory now, as the Server names it, `local` for this
	 * computer; the session follows the Workspace to another machine.
	 */
	readonly machine: string;
	readonly mutations: FileMutationPort;
	/** Save As's pickers, which browse the whole machine; only with `files-edit`. */
	readonly pickers: FilePickerPort;
	/**
	 * That machine is another computer, a saved machine the hub reaches, as a VS Code remote window's
	 * is; such a file asks before it opens past a smaller size.
	 */
	readonly remote: boolean;
	/** Quick Open's file lists and typed paths, and the Search view's text searches; only with `files-search`. */
	readonly search: FileSearchPort;
	/**
	 * The terminal whose files the session shows, by its Presentation: those of the machine that runs
	 * it, rooted where it stands. Null where it shows its Workspace's own; only with `files-terminal`.
	 */
	readonly terminal: string | null;
	/** Brings the Client's own files in; only with `files-edit`. */
	readonly transfers: FileTransferPort;
	readonly tree: FileTreePort;
	/** The Workspace whose files, or whose terminal's, the session shows. */
	readonly workspaceId: string;
	/** Ends the session's streams, cursors and grants; its pending requests settle `cancelled`. */
	close(): void;
	/** Follows the root stream: a snapshot first, then updates for loaded folders and opened files. */
	subscribe(listener: (event: FileRootEvent) => void): () => void;
}

/**
 * The terminal of files on a machine where no terminal of their Workspace runs any more, so that
 * nothing reads them: a Presentation no Session has. The Workspace's own session, which a file without
 * a terminal reads through, would read the same path on the Workspace's machine instead.
 */
export const NO_FILE_TERMINAL = 'f'.repeat(32);

/**
 * Where the Client's file sessions come from: one per Workspace, and one per terminal a File Bar
 * follows, opened on first need.
 */
export interface FileSessionPort {
	/** What every session it opens offers. */
	readonly capabilities: ReadonlySet<FileCapability>;
	/**
	 * The Session whose Workspaces they are, by its name in lower case, as letter case does not tell
	 * Sessions apart; what this device keeps of a Workspace between runs goes by it and the
	 * Workspace's machine. Null where the Client cannot name the Session, and keeps nothing.
	 */
	readonly session: string | null;
	/**
	 * The machine that holds a Workspace's files now, or that runs a terminal, given by its
	 * Presentation, as the Server names it, `local` for this computer; the Workspace's session follows
	 * its files there.
	 */
	machineOf(id: string): string;
	/**
	 * The folder a Workspace's files stand in now, as the Session states it; null for one without a
	 * folder, and for a terminal, whose folder only the machine that runs it knows.
	 */
	folderOf(id: string): string | null;
	/** Whether the Session still has a Workspace, or a terminal given by its Presentation. */
	has(id: string): boolean;
	/**
	 * Opens a session of a Workspace's files, or with `terminal` of that terminal's; the backend
	 * starts nothing until its first request or subscription.
	 */
	open(workspaceId: string, terminal: string | null): FileWorkspaceSession;
	/** Calls `listener` each time a Workspace or a terminal may have come, gone or changed machine. */
	subscribe(listener: () => void): () => void;
}
