import type { ActionResult, ActionScope } from '@orchbee/actions';

import type { FileOverlayOpenFile } from '../../file-overlay';
import {
	filePathKey,
	fileRequestId,
	isFilePathWithin,
	readFileSnapshot,
	type FileSessionRegistry,
	type FileWorkspaceSession,
} from '../../file-session';
import type { WorkbenchSettingsFilePlace } from '../actions/workbench-action-ids';

/** The settings file and the shown Workspace's files through which this window reaches it. */
export interface SettingsFileSource {
	/** The file the Session reads, on this computer. */
	readonly path: string;
	/**
	 * A terminal, by its Presentation, that runs on this computer, where the Workspace runs on another
	 * machine; null where the Workspace's own files are this computer's.
	 */
	readonly terminal: string | null;
	readonly workspaceId: string;
}

interface SettingsFileContext {
	/** The Workbench's own scope, where the file overlay's open Action resolves. */
	readonly actionScope: ActionScope;
	/** Opens a file in the shown Workspace's overlay. */
	readonly openFile: FileOverlayOpenFile;
	readonly sessions: FileSessionRegistry;
}

/**
 * Makes the settings file, empty, where none exists yet, as none does while every setting has its
 * default. What keeps it from being made, its tab then says, as of any file that cannot open.
 */
async function createMissing(
	{ capabilities, content, grants }: FileWorkspaceSession,
	path: string,
	signal: AbortSignal,
): Promise<void> {
	const found = await grants.grant(path, 'save-as', signal);
	if (found.kind === 'error') return;
	try {
		if (found.value !== null || signal.aborted || !capabilities.has('files-edit')) return;
		await content.write(
			{
				bom: false,
				encoding: 'utf8',
				path,
				precondition: 'create',
				recorded: false,
				requestId: fileRequestId(),
				text: '',
			},
			signal,
		);
	} finally {
		// The tab that shows the file holds a grant of its own.
		grants.ungrant([path]);
	}
}

/**
 * Opens the settings file as a tab of the shown Workspace that takes the keys, with the cursor at
 * `place`, where the file could not be read, or else where it was left.
 */
export async function openSettingsFile(
	{ actionScope, openFile, sessions }: SettingsFileContext,
	{ path, terminal, workspaceId }: SettingsFileSource,
	place: WorkbenchSettingsFilePlace | undefined,
	signal: AbortSignal,
): Promise<ActionResult<void>> {
	const hold = sessions.hold(workspaceId, terminal);
	try {
		const snapshot = await readFileSnapshot(hold.session, signal);
		if (signal.aborted) return { kind: 'cancelled' };
		if (snapshot === null) return { code: 'timeout', kind: 'blocked' };
		const { root, rules } = snapshot;
		await createMissing(hold.session, path, signal);
		if (signal.aborted) return { kind: 'cancelled' };
		const inside = root.state === 'present' && isFilePathWithin(path, root.path, rules);
		return await openFile(
			{
				focus: true,
				grant: inside ? undefined : 'quick-open',
				preview: false,
				resource: { key: filePathKey(path, rules), path },
				selection:
					place === undefined
						? undefined
						: {
								endColumn: place.column,
								endLineNumber: place.line,
								startColumn: place.column,
								startLineNumber: place.line,
							},
				terminal,
				workspaceId,
			},
			{ scope: actionScope, source: 'programmatic' },
		).completion;
	} finally {
		hold.release();
	}
}
