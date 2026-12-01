import type { FileExplorerFocus } from '../../../../file-explorer';
import type { ViewSectionToggle } from '../../../../view-section';

/** What the column asks of the Explorer. */
export interface FileBarExplorerFocus extends FileExplorerFocus {
	/** The checkboxes that show and hide the Explorer's views, as they are now. */
	sections(): readonly ViewSectionToggle[];
}
