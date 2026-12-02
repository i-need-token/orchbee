import {
	ContextMenuCheckboxItem,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuShortcut,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type {
	FileOverlayMenuCommand,
	FileOverlayMenuEntry,
} from '../../../../../../../../../../file-overlay-contract';
import styles from './FileTabEditorMenu.module.css';

interface FileTabEditorMenuProps {
	readonly entries: readonly FileOverlayMenuEntry[];
	readonly finalFocus: () => false;
	readonly onChoose: (entry: FileOverlayMenuCommand) => void;
}

/**
 * The text editor's menu, which shows VS Code's editor context menu: its items in VS Code's groups,
 * with VS Code's labels, checks and keys.
 */
export function FileTabEditorMenu({
	entries,
	finalFocus,
	onChoose,
}: FileTabEditorMenuProps): ReactNode {
	return (
		<ContextMenuContent className={styles['menu']} finalFocus={finalFocus}>
			{entries.map((entry) => {
				if (entry.kind === 'separator') return <ContextMenuSeparator key={entry.id} />;
				const { checked, disabled, id, label, shortcut } = entry;
				const shown = (
					<>
						{label}
						{shortcut === undefined ? null : <ContextMenuShortcut>{shortcut}</ContextMenuShortcut>}
					</>
				);
				return checked === undefined ? (
					<ContextMenuItem key={id} disabled={disabled} onClick={() => onChoose(entry)}>
						{shown}
					</ContextMenuItem>
				) : (
					<ContextMenuCheckboxItem
						key={id}
						checked={checked}
						closeOnClick
						disabled={disabled}
						onClick={() => onChoose(entry)}
					>
						{shown}
					</ContextMenuCheckboxItem>
				);
			})}
		</ContextMenuContent>
	);
}
