import {
	ContextMenuGroup,
	ContextMenuItem,
	ContextMenuLabel,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	ProductIcon,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type {
	WorkbenchActionMenuCells,
	WorkbenchActionMenuGroup,
} from '../../types/workbench-action-menu';
import styles from './WorkbenchActionMenuColumnsGroup.module.css';

const PARTS = {
	context: { Group: ContextMenuGroup, Item: ContextMenuItem, Label: ContextMenuLabel },
	dropdown: { Group: DropdownMenuGroup, Item: DropdownMenuItem, Label: DropdownMenuLabel },
} as const;

interface WorkbenchActionMenuColumnsGroupProps {
	/** The names of the group's columns, in order. */
	readonly columns: readonly string[];
	readonly group: WorkbenchActionMenuGroup;
	readonly menu: keyof typeof PARTS;
}

/**
 * A group whose rows end in columns, as Change machine's list of machines does: its heading ends
 * with the columns' names, and each row's cells stand under them, a figure at the end of its column
 * so the figures of every row line up, or one word from the first column's start. The heading and
 * the rows share the group's tracks, each column as wide as its name or its widest cell, and the menu
 * that holds the group widens to fit them; where the room beside the menu's trigger is narrower, the
 * rows' labels give way first, and a window too narrow to leave them room shows them alone.
 */
export function WorkbenchActionMenuColumnsGroup({
	columns,
	group,
	menu,
}: WorkbenchActionMenuColumnsGroupProps): ReactNode {
	const { Group, Item, Label } = PARTS[menu];
	return (
		<Group className={styles['group']} data-menu-columns=''>
			{group.label === undefined ? null : (
				<Label className={styles['heading']}>
					<span className={styles['title']}>{group.label}</span>
					{columns.map((name, index) => (
						// Each row's accessible name says what its cells are, so the names only show.
						<span key={index} aria-hidden='true' className={styles['name']}>
							{name}
						</span>
					))}
				</Label>
			)}
			{group.commands.map((command) => (
				<Item
					key={command.id}
					aria-label={command.accessibleLabel}
					className={styles['row']}
					disabled={command.disabled}
					variant={command.destructive === true ? 'destructive' : 'default'}
					onClick={command.onSelect}
				>
					{command.leadingMark ?? <ProductIcon name={command.icon} size='menu-leading' />}
					<span
						className={styles['label']}
						data-spans={command.cells === undefined ? '' : undefined}
					>
						{command.label}
					</span>
					{command.cells === undefined ? null : cellsOf(command.cells)}
				</Item>
			))}
		</Group>
	);
}

/** A row's cells: a figure under each column in order, or one word across them all. */
function cellsOf(cells: WorkbenchActionMenuCells): ReactNode {
	if (cells.kind === 'word') return <span className={styles['word']}>{cells.text}</span>;
	return cells.figures.map((figure, index) => (
		<span key={index} className={styles['figure']} data-low={figure.low ? '' : undefined}>
			{figure.text}
		</span>
	));
}
