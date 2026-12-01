import type { FileOverlayFolders } from '../../file-overlay';
import type { FileResult, FileSessionRegistry } from '../../file-session';
import { listPickerFolder } from './listPickerFolder';

/**
 * The folders a breadcrumb lists, read as Save As's picker reads them: any folder of the Workspace's
 * machine, without watching it. The file session stays open until they close.
 */
export async function openBreadcrumbsFolders(
	sessions: FileSessionRegistry | null,
	workspaceId: string | null,
	signal: AbortSignal,
): Promise<FileResult<FileOverlayFolders>> {
	if (sessions === null || workspaceId === null) {
		return { error: { code: 'unavailable' }, kind: 'error' };
	}
	const hold = sessions.hold(workspaceId);
	const opened = await hold.session.pickers.open(signal);
	if (opened.kind === 'error') {
		hold.release();
		return opened;
	}
	const picker = opened.value;
	return {
		kind: 'ok',
		value: {
			close: () => {
				picker.close();
				hold.release();
			},
			list: (path, listing) => listPickerFolder(picker, path, listing),
		},
	};
}
