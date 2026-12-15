import {
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuLabel,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
	ProductIcon,
} from '@orchbee/ui/components';
import * as React from 'react';

import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
	WorkbenchActionMenuGroup,
} from '../../types/workbench-action-menu';
import { WorkbenchActionMenuColumnsGroup } from '../workbench-action-menu-columns-group/WorkbenchActionMenuColumnsGroup';
import { WorkbenchActionMenuSearchList } from '../workbench-action-menu-search-list/WorkbenchActionMenuSearchList';
import { WorkbenchActionMenuSearchSubmenu } from '../workbench-action-menu-search-submenu/WorkbenchActionMenuSearchSubmenu';
import styles from './WorkbenchActionDropdownMenuContent.module.css';

interface WorkbenchActionDropdownMenuContentProps {
	readonly align?: 'end' | 'start';
	readonly alignOffset?: number | undefined;
	readonly entries: readonly WorkbenchActionMenuEntry[];
	readonly finalFocus?: React.ComponentProps<typeof DropdownMenuContent>['finalFocus'];
	/**
	 * Whether opening highlights the first row that can be chosen, as a menu the keyboard opens from
	 * its trigger does, for a menu a key opens with no trigger to press.
	 */
	readonly highlightFirst?: boolean | undefined;
	readonly side?: 'bottom' | 'right' | 'top';
	readonly sideOffset?: number | undefined;
}

export function WorkbenchActionDropdownMenuContent({
	align = 'end',
	alignOffset,
	entries,
	finalFocus,
	highlightFirst = false,
	side = 'bottom',
	sideOffset,
}: WorkbenchActionDropdownMenuContentProps): React.ReactNode {
	const popup = React.useRef<HTMLDivElement>(null);
	const commandItem = (command: WorkbenchActionMenuCommand) => (
		<DropdownMenuItem
			key={command.id}
			disabled={command.disabled}
			variant={command.destructive === true ? 'destructive' : 'default'}
			onClick={command.onSelect}
		>
			{command.leadingMark ?? <ProductIcon name={command.icon} size='menu-leading' />}
			{command.label}
			{(command.shortcut ?? command.detail) === undefined ? null : (
				<DropdownMenuShortcut>{command.shortcut ?? command.detail}</DropdownMenuShortcut>
			)}
		</DropdownMenuItem>
	);
	const groupItem = (group: WorkbenchActionMenuGroup) =>
		group.columns === undefined ? (
			<DropdownMenuGroup key={group.id}>
				{group.label === undefined ? null : <DropdownMenuLabel>{group.label}</DropdownMenuLabel>}
				{group.commands.map(commandItem)}
			</DropdownMenuGroup>
		) : (
			<WorkbenchActionMenuColumnsGroup
				key={group.id}
				columns={group.columns}
				group={group}
				menu='dropdown'
			/>
		);
	const groupItems = (groups: readonly WorkbenchActionMenuGroup[]) =>
		groups.map((group, index) => (
			<React.Fragment key={group.id}>
				{index === 0 ? null : <DropdownMenuSeparator />}
				{groupItem(group)}
			</React.Fragment>
		));
	return (
		<DropdownMenuContent
			align={align}
			alignOffset={alignOffset}
			className={styles['menu']}
			finalFocus={finalFocus}
			ref={popup}
			side={side}
			sideOffset={sideOffset}
			{...(highlightFirst
				? {
						// A focused row is the highlighted one.
						initialFocus: () =>
							popup.current?.querySelector<HTMLElement>('[role="menuitem"]:not([data-disabled])') ??
							true,
					}
				: {})}
		>
			{entries.map((entry) => {
				switch (entry.kind) {
					case 'command':
						return commandItem(entry);
					case 'group':
						return groupItem(entry);
					case 'separator':
						return <DropdownMenuSeparator key={entry.id} />;
					case 'catalog':
						return (
							<WorkbenchActionMenuSearchList
								key={entry.id}
								catalog={entry}
								renderGroups={groupItems}
							/>
						);
					case 'search-submenu':
						return (
							<WorkbenchActionMenuSearchSubmenu
								key={entry.id}
								entry={entry}
								menu='dropdown'
								renderGroups={groupItems}
							/>
						);
					case 'submenu':
						return (
							<DropdownMenuSub key={entry.id} onOpenChange={entry.onOpenChange}>
								<DropdownMenuSubTrigger>
									<ProductIcon name={entry.icon} size='menu-leading' />
									{entry.label}
								</DropdownMenuSubTrigger>
								<DropdownMenuSubContent className={styles['menu']}>
									{groupItems(entry.groups)}
								</DropdownMenuSubContent>
							</DropdownMenuSub>
						);
				}
			})}
		</DropdownMenuContent>
	);
}
