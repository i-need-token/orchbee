import type { FileOverlayFileGit } from '../../../../../../../file-overlay-contract';
import {
	useFileOverlayHostChanges,
	useFileOverlayHostStore,
} from '../../../../../contexts/file-overlay-host-store';

/**
 * Git for the file whose editor a tab shows, the same object while it shows it; null for a tab that is
 * not open, for a null one and for one without such a file.
 */
export function useFileTabGit(tabId: string | null): FileOverlayFileGit | null {
	const changes = useFileOverlayHostChanges();
	const tab = useFileOverlayHostStore((state) => state.tabs.tabs.find(({ id }) => id === tabId));
	return tab === undefined ? null : (changes?.git(tab) ?? null);
}
