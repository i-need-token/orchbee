import type { FileTabChangeList } from '../../../../../../../../../../file-tab-inputs';
import type {
	FileOverlayChange,
	FileOverlayChanges,
} from '../../../../../../../../../file-overlay-contract';

/** A list's changes; null until they are read. */
export function listedChanges(
	changes: FileOverlayChanges,
	list: FileTabChangeList,
): readonly FileOverlayChange[] | null {
	switch (list.kind) {
		case 'commit-diff':
			return changes.commit(list.repository, list.commit, list.parent);
		case 'multi-diff':
			return changes.group(list.repository, list.group);
		case 'stash-diff':
			return changes.stash(list);
	}
}
