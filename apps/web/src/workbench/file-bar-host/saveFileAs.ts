import type { FileTabContents } from '../../file-overlay';
import {
	filePathKey,
	fileRequestId,
	readFilePathRules,
	type FileError,
	type FileSessionRegistry,
} from '../../file-session';
import type { WorkbenchFileSaveTarget } from './fileSaveTargetOf';
import type { WorkbenchFileSaves } from './WorkbenchFileSaves';

/** What a Save As needs of the Workbench. */
export interface FileSaveAsContext {
	/** Saves the file in place when the person chose the file itself, and says why one failed. */
	readonly saves: WorkbenchFileSaves;
	/** The Client's file sessions, which grant and write the new file. */
	readonly sessions: FileSessionRegistry;
}

/** One Save As, after the person chose where to save. */
export interface FileSaveAsRequest {
	/** The content behind the Workspace's tabs, whose tab shows the new file once it is written. */
	readonly contents: FileTabContents;
	/** The file chosen, as the Workspace's machine spells it. */
	readonly path: string;
	/** The file whose text is saved. */
	readonly source: WorkbenchFileSaveTarget;
	/** The tab that asked, the file's own or a diff of it. */
	readonly tabId: string;
	/** Clears a read-only file's attribute first, as Overwrite does on a read-only file. */
	readonly unlock?: boolean | undefined;
}

/**
 * VS Code's Save As once the person chose a file: the file itself saves in place, even without
 * unsaved edits; any other file, anywhere on the Workspace's machine, takes the text in the encoding,
 * byte order mark and line ending it was read with, replacing what is there, since the dialog that
 * chose it asked before replacing a file. The saved file then goes back to its contents on disk, and
 * the tab shows the new file in its place, as VS Code reverts the source and replaces its editor. A
 * failure says why on the saved file's card, whose button writes the new file again. Answers whether
 * the text was saved.
 */
export async function saveFileAs(
	context: FileSaveAsContext,
	request: FileSaveAsRequest,
	signal: AbortSignal,
): Promise<boolean> {
	const { saves, sessions } = context;
	const { contents, path, source, tabId, unlock } = request;
	const state = source.document.getState();
	if (state.kind !== 'text') return false;
	const { bom, encoding } = state.content;
	const text = state.model.getValue();
	const failed = (code: FileError['code']): false => {
		saves.saveAsFailed(source, path, code, (again) => {
			void saveFileAs(context, { ...request, unlock: again }, new AbortController().signal);
		});
		return false;
	};
	const hold = sessions.hold(source.workspaceId);
	const { session } = hold;
	try {
		const rules = await readFilePathRules(session, signal);
		if (signal.aborted) return false;
		if (rules === null) return failed('failed');
		const resource = { key: filePathKey(path, rules), path };
		if (resource.key === source.resource.key) {
			return await saves.save(source, { force: true, unlock });
		}
		const granted = await session.grants.grant(path, 'save-as', signal);
		if (granted.kind === 'error') return failed(granted.error.code);
		try {
			const written = await session.content.write(
				{
					bom,
					encoding,
					path,
					precondition: granted.value === null ? 'create' : 'none',
					requestId: fileRequestId(),
					text,
					unlock,
				},
				signal,
			);
			if (written.kind === 'error') return failed(written.error.code);
			// A failed revert leaves the edits in the saved file's document, which the tab gives up.
			await source.document.revert();
			contents.savedAs(tabId, resource, encoding);
			return true;
		} finally {
			// The tab that shows the new file holds its own grant from here on.
			session.grants.ungrant([path]);
		}
	} finally {
		hold.release();
	}
}
