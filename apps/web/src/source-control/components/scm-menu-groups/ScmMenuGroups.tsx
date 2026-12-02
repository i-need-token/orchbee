import {
	ContextMenuCheckboxItem,
	ContextMenuGroup,
	ContextMenuItem,
	ContextMenuRadioGroup,
	ContextMenuRadioItem,
	ContextMenuSeparator,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	DropdownMenuCheckboxItem,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import type { MenuChoice } from '../../../view-section';
import type { SourceControlMenuGroup } from '../../types/source-control-menu';
import styles from './ScmMenuGroups.module.css';

const PARTS = {
	context: {
		CheckboxItem: ContextMenuCheckboxItem,
		Group: ContextMenuGroup,
		Item: ContextMenuItem,
		RadioGroup: ContextMenuRadioGroup,
		RadioItem: ContextMenuRadioItem,
		Separator: ContextMenuSeparator,
		Sub: ContextMenuSub,
		SubContent: ContextMenuSubContent,
		SubTrigger: ContextMenuSubTrigger,
	},
	dropdown: {
		CheckboxItem: DropdownMenuCheckboxItem,
		Group: DropdownMenuGroup,
		Item: DropdownMenuItem,
		RadioGroup: DropdownMenuRadioGroup,
		RadioItem: DropdownMenuRadioItem,
		Separator: DropdownMenuSeparator,
		Sub: DropdownMenuSub,
		SubContent: DropdownMenuSubContent,
		SubTrigger: DropdownMenuSubTrigger,
	},
} as const;

interface ScmMenuGroupsProps {
	/** Takes what a chosen row runs. */
	readonly choose: MenuChoice['choose'];
	readonly groups: readonly SourceControlMenuGroup[];
	/** The kind of menu that holds the rows. */
	readonly menu: keyof typeof PARTS;
}

/**
 * A Source Control menu's rows as VS Code draws them: text without icons, in groups with a separator
 * between each two, a choice group's choice in force and the toggles that are on checked, and submenus
 * of the same.
 */
export function ScmMenuGroups({ choose, groups, menu }: ScmMenuGroupsProps): React.ReactNode {
	const {
		CheckboxItem,
		Group,
		Item,
		RadioGroup,
		RadioItem,
		Separator,
		Sub,
		SubContent,
		SubTrigger,
	} = PARTS[menu];
	return groups.map((group, index) => (
		<React.Fragment key={group.rows[0]?.id ?? index}>
			{index > 0 ? <Separator /> : null}
			{group.kind === 'choice' ? (
				<RadioGroup value={group.rows.find((row) => row.checked)?.id ?? null}>
					{group.rows.map((row) => (
						<RadioItem
							key={row.id}
							closeOnClick
							disabled={row.disabled}
							value={row.id}
							onClick={() => choose(row.onSelect)}
						>
							{row.label}
						</RadioItem>
					))}
				</RadioGroup>
			) : (
				<Group>
					{group.rows.map((row) => {
						if ('groups' in row) {
							return (
								<Sub key={row.id}>
									<SubTrigger>{row.label}</SubTrigger>
									<SubContent className={styles['menu']}>
										<ScmMenuGroups choose={choose} groups={row.groups} menu={menu} />
									</SubContent>
								</Sub>
							);
						}
						const { checked, disabled, id, label, onSelect } = row;
						return group.kind === 'toggles' ? (
							<CheckboxItem
								key={id}
								checked={checked}
								closeOnClick
								disabled={disabled}
								onClick={() => choose(onSelect)}
							>
								{label}
							</CheckboxItem>
						) : (
							<Item key={id} disabled={disabled} onClick={() => choose(onSelect)}>
								{label}
							</Item>
						);
					})}
				</Group>
			)}
		</React.Fragment>
	));
}
