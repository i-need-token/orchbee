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
	return list.kind === 'commit-diff'
		? changes.commit(list.repository, list.commit, list.parent)
		: changes.group(list.repository, list.group);
}
