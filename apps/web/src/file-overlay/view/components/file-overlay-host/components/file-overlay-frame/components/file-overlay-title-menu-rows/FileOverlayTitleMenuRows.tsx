import {
	DropdownMenuCheckboxItem,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type {
	FileOverlayMenuCommand,
	FileOverlayTitleMenuEntry,
} from '../../../../../../file-overlay-contract';
import styles from './FileOverlayTitleMenuRows.module.css';

interface FileOverlayTitleMenuRowsProps {
	readonly entries: readonly FileOverlayTitleMenuEntry[];
	/** Whether the rows start as far in as the rows with icons beside them in the menu. */
	readonly inset?: boolean | undefined;
	readonly onChoose: (entry: FileOverlayMenuCommand) => void;
}

/** The rows of an editor title's menu, inside whichever dropdown menu shows them. */
export function FileOverlayTitleMenuRows({
	entries,
	inset = false,
	onChoose,
}: FileOverlayTitleMenuRowsProps): ReactNode {
	return entries.map((entry) => {
		switch (entry.kind) {
			case 'separator':
				return <DropdownMenuSeparator key={entry.id} />;
			case 'submenu':
				return (
					<DropdownMenuSub key={entry.id}>
						<DropdownMenuSubTrigger inset={inset}>{entry.label}</DropdownMenuSubTrigger>
						<DropdownMenuSubContent className={styles['submenu']}>
							<FileOverlayTitleMenuRows entries={entry.entries} onChoose={onChoose} />
						</DropdownMenuSubContent>
					</DropdownMenuSub>
				);
			case 'command': {
				const { checked, disabled, id, label, shortcut } = entry;
				const row = (
					<>
						{label}
						{shortcut === undefined ? null : (
							<DropdownMenuShortcut>{shortcut}</DropdownMenuShortcut>
						)}
					</>
				);
				return checked === undefined ? (
					<DropdownMenuItem
						disabled={disabled}
						inset={inset}
						key={id}
						onClick={() => onChoose(entry)}
					>
						{row}
					</DropdownMenuItem>
				) : (
					<DropdownMenuCheckboxItem
						checked={checked}
						closeOnClick
						disabled={disabled}
						inset={inset}
						key={id}
						onClick={() => onChoose(entry)}
					>
						{row}
					</DropdownMenuCheckboxItem>
				);
			}
		}
	});
}
