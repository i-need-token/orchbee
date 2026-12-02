import {
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuShortcut,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type {
	FileOverlayMenuCommand,
	FileOverlayMenuEntry,
} from '../../../../../../../../file-overlay-contract';
import styles from './FileTabMenu.module.css';

interface FileTabMenuProps {
	readonly entries: readonly FileOverlayMenuEntry[];
	readonly finalFocus: () => false;
	readonly onChoose: (entry: FileOverlayMenuCommand) => void;
}

/**
 * A file tab's menu, which shows VS Code's tab menu: its items in VS Code's groups, with VS Code's
 * labels and none of the icons VS Code does not show there.
 */
export function FileTabMenu({ entries, finalFocus, onChoose }: FileTabMenuProps): ReactNode {
	return (
		<ContextMenuContent className={styles['menu']} finalFocus={finalFocus}>
			{entries.map((entry) =>
				entry.kind === 'separator' ? (
					<ContextMenuSeparator key={entry.id} />
				) : (
					<ContextMenuItem key={entry.id} disabled={entry.disabled} onClick={() => onChoose(entry)}>
						{entry.label}
						{entry.shortcut === undefined ? null : (
							<ContextMenuShortcut>{entry.shortcut}</ContextMenuShortcut>
						)}
					</ContextMenuItem>
				),
			)}
		</ContextMenuContent>
	);
}
