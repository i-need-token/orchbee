import type { FileOverlayFolders, FileOverlayPlace } from '../../file-overlay';
import { readFileSnapshot, type FileResult, type FileSessionRegistry } from '../../file-session';
import { listPickerFolder } from './listPickerFolder';

/** The folders a breadcrumb lists, and the root and spelling of the files among them. */
export interface BreadcrumbsFolders extends FileOverlayFolders {
	/** Where the files the folders hold are; a file outside its root opens as a pick in Quick Open. */
	readonly place: FileOverlayPlace;
}

/**
 * The folders a breadcrumb lists, read as Save As's picker reads them: any folder of the machine of
 * the files the tab shows, the Workspace's or, with `terminal`, those of the machine that runs that
 * terminal, without watching it. The file session stays open until they close.
 */
export async function openBreadcrumbsFolders(
	sessions: FileSessionRegistry | null,
	workspaceId: string | null,
	terminal: string | null,
	signal: AbortSignal,
): Promise<FileResult<BreadcrumbsFolders>> {
	if (sessions === null || workspaceId === null) {
		return { error: { code: 'unavailable' }, kind: 'error' };
	}
	const hold = sessions.hold(workspaceId, terminal);
	const snapshot = await readFileSnapshot(hold.session, signal);
	if (snapshot === null) {
		hold.release();
		return { error: { code: signal.aborted ? 'cancelled' : 'timeout' }, kind: 'error' };
	}
	const opened = await hold.session.pickers.open(signal);
	if (opened.kind === 'error') {
		hold.release();
		return opened;
	}
	const picker = opened.value;
	const { root, rules } = snapshot;
	return {
		kind: 'ok',
		value: {
			close: () => {
				picker.close();
				hold.release();
			},
			list: (path, listing) => listPickerFolder(picker, path, listing),
			place: { root: root.state === 'none' ? null : root.path, rules },
		},
	};
}
