import { fileContentTab, fileTabIcon, fileTabPath, splitFileTabPath } from '../../file-overlay';
import type { FileContentIcon } from '../contexts/file-content-icon-context';

/**
 * The icon of a file content, the same as in the row of the overlay's tabs: its view's own, or that
 * of the one file it shows, whatever its opener titled it; null for a view this Client cannot read.
 */
export function readFileContentIcon(content: {
	readonly editor: string | null;
	readonly machine: string;
}): FileContentIcon | null {
	const tab = fileContentTab(content, content.machine);
	if (tab === null) return null;
	const view = fileTabIcon(tab.input);
	if (view !== null) return { kind: 'view', name: view };
	const path = fileTabPath(tab.input);
	return { kind: 'file', name: splitFileTabPath(path).name, path };
}
