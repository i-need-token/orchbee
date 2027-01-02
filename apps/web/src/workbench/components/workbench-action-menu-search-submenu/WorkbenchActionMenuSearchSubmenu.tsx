import {
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	useMenuClose,
} from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type {
	WorkbenchActionMenuGroup,
	WorkbenchActionMenuSearchSubmenu as SearchSubmenu,
} from '../../types/workbench-action-menu';
import { WorkbenchActionMenuSearchList } from '../workbench-action-menu-search-list/WorkbenchActionMenuSearchList';
import styles from './WorkbenchActionMenuSearchSubmenu.module.css';

/** The arrow a command row shows at its end, whose press opens the row's submenu. */
const SUBMENU_MARK = '[data-submenu-mark]';

const PARTS = {
	context: {
		Sub: ContextMenuSub,
		SubContent: ContextMenuSubContent,
		SubTrigger: ContextMenuSubTrigger,
	},
	dropdown: {
		Sub: DropdownMenuSub,
		SubContent: DropdownMenuSubContent,
		SubTrigger: DropdownMenuSubTrigger,
	},
} as const;

interface WorkbenchActionMenuSearchSubmenuProps {
	readonly entry: SearchSubmenu;
	readonly menu: keyof typeof PARTS;
	/** The surrounding menu's own groups and rows, so a choice closes that menu as any row does. */
	readonly renderGroups: (groups: readonly WorkbenchActionMenuGroup[]) => ReactNode;
}

function onMark(target: EventTarget | null | undefined): boolean {
	return target instanceof Element && target.closest(SUBMENU_MARK) !== null;
}

/**
 * A row whose submenu lists a catalog under a search field. A row that is also a command composes as
 * the Session switcher's rows do: its press, Enter or Space runs the command and closes the menu,
 * while →, a right-click or its arrow opens the submenu, which ← and Escape close.
 */
export function WorkbenchActionMenuSearchSubmenu({
	entry,
	menu,
	renderGroups,
}: WorkbenchActionMenuSearchSubmenuProps): ReactNode {
	const { Sub, SubContent, SubTrigger } = PARTS[menu];
	const close = useMenuClose();
	const [open, setOpen] = useState(false);
	const opened = (next: boolean): void => {
		setOpen(next);
		entry.onOpenChange?.(next);
	};
	const command = entry.onSelect;
	const label = (
		<>
			<ProductIcon name={entry.icon} size='menu-leading' />
			{entry.label}
		</>
	);
	const content = (
		<SubContent className={styles[entry.wide === true ? 'wide' : 'menu']}>
			<WorkbenchActionMenuSearchList catalog={entry} renderGroups={renderGroups} />
		</SubContent>
	);
	if (command === undefined) {
		return (
			<Sub onOpenChange={entry.onOpenChange}>
				<SubTrigger>{label}</SubTrigger>
				{content}
			</Sub>
		);
	}
	const arrow = <ProductIcon name='chevron-right' />;
	const mark = <span aria-hidden='true' className={styles['mark']} data-submenu-mark='' />;
	return (
		<Sub
			open={open}
			onOpenChange={(next, details) => {
				// A press on the row itself runs its command, so only →, a right-click or the arrow opens it.
				if (!next) opened(false);
				else if (details.reason === 'list-navigation' || onMark(details.event?.target))
					opened(true);
			}}
		>
			<SubTrigger
				className={styles['row']}
				disclosure={false}
				openOnHover={false}
				onClick={(event) => {
					if (onMark(event.target)) return;
					command();
					close();
				}}
				onContextMenu={(event) => {
					event.preventDefault();
					opened(true);
				}}
			>
				{label}
				{entry.submenuLabel === undefined ? (
					<span aria-hidden='true' className={styles['mark']} data-submenu-mark=''>
						{arrow}
					</span>
				) : (
					<Tooltip>
						<TooltipTrigger render={mark}>{arrow}</TooltipTrigger>
						<TooltipContent side='right'>{entry.submenuLabel}</TooltipContent>
					</Tooltip>
				)}
			</SubTrigger>
			{content}
		</Sub>
	);
}
