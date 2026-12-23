import {
	ContextMenuGroup,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuShortcut,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	ProductIcon,
} from '@orchbee/ui/components';
import { Fragment, type ReactNode } from 'react';

import type { MenuChoice } from '../../../../../view-section';
import type { GraphMenuGroup } from '../../../../types/graph-menu';
import styles from './GitGraphMenuGroups.module.css';

const PARTS = {
	context: {
		Group: ContextMenuGroup,
		Item: ContextMenuItem,
		Separator: ContextMenuSeparator,
		Shortcut: ContextMenuShortcut,
		Sub: ContextMenuSub,
		SubContent: ContextMenuSubContent,
		SubTrigger: ContextMenuSubTrigger,
	},
	dropdown: {
		Group: DropdownMenuGroup,
		Item: DropdownMenuItem,
		Separator: DropdownMenuSeparator,
		Shortcut: DropdownMenuShortcut,
		Sub: DropdownMenuSub,
		SubContent: DropdownMenuSubContent,
		SubTrigger: DropdownMenuSubTrigger,
	},
} as const;

interface GitGraphMenuGroupsProps {
	/** Takes what a chosen row runs. */
	readonly choose: MenuChoice['choose'];
	readonly groups: readonly GraphMenuGroup[];
	/** The kind of menu that holds the rows. */
	readonly menu: keyof typeof PARTS;
}

/**
 * The rows of a menu of the graph. At a row's end stands why it cannot run now, or else its keys, or
 * else Git's own word for it.
 */
export function GitGraphMenuGroups({ choose, groups, menu }: GitGraphMenuGroupsProps): ReactNode {
	const { Group, Item, Separator, Shortcut, Sub, SubContent, SubTrigger } = PARTS[menu];
	return groups.map((group, index) => (
		<Fragment key={group[0]?.id ?? index}>
			{index > 0 ? <Separator /> : null}
			<Group>
				{group.map(({ destructive, disabled, hint, icon, id, items, label, run, shortcut }) => {
					const trailing = disabled ?? shortcut ?? hint;
					const content = (
						<>
							<ProductIcon name={icon} size='menu-leading' />
							<span className={styles['label']}>{label}</span>
						</>
					);
					return items === undefined ? (
						<Item
							disabled={disabled !== undefined}
							key={id}
							variant={destructive === true ? 'destructive' : 'default'}
							onClick={() => choose(run)}
						>
							{content}
							{trailing === undefined ? null : (
								<Shortcut className={styles[trailing === shortcut ? 'keys' : 'words']}>
									{trailing}
								</Shortcut>
							)}
						</Item>
					) : (
						<Sub key={id}>
							<SubTrigger>{content}</SubTrigger>
							<SubContent className={styles['menu']}>
								<GitGraphMenuGroups choose={choose} groups={items} menu={menu} />
							</SubContent>
						</Sub>
					);
				})}
			</Group>
		</Fragment>
	));
}
