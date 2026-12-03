import {
	ContextMenuGroup,
	ContextMenuItem,
	ContextMenuLabel,
	ContextMenuRadioGroup,
	ContextMenuRadioItem,
	ContextMenuSeparator,
	ContextMenuShortcut,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ProductIcon,
} from '@orchbee/ui/components';
import * as React from 'react';

import type {
	WorkbenchActionMenuChoice,
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
	WorkbenchActionMenuGroup,
} from '../../types/workbench-action-menu';
import { WorkbenchActionMenuSearchList } from '../workbench-action-menu-search-list/WorkbenchActionMenuSearchList';
import { WorkbenchActionMenuSearchSubmenu } from '../workbench-action-menu-search-submenu/WorkbenchActionMenuSearchSubmenu';

interface WorkbenchActionContextMenuItemsProps {
	/** A choice shows only in a context menu: no ellipsis menu holds one. */
	readonly entries: readonly (WorkbenchActionMenuChoice | WorkbenchActionMenuEntry)[];
}

/**
 * A context menu's rows for `entries`, inside whichever context menu holds them: a Workbench menu of
 * its own, or a menu another owner composes, such as the Tab strip's Tab menu.
 */
export function WorkbenchActionContextMenuItems({
	entries,
}: WorkbenchActionContextMenuItemsProps): React.ReactNode {
	const commandItem = (command: WorkbenchActionMenuCommand) => (
		<ContextMenuItem
			key={command.id}
			disabled={command.disabled}
			variant={command.destructive === true ? 'destructive' : 'default'}
			onClick={command.onSelect}
		>
			{command.leadingMark ?? <ProductIcon name={command.icon} size='menu-leading' />}
			{command.label}
			{(command.shortcut ?? command.detail) === undefined ? null : (
				<ContextMenuShortcut>{command.shortcut ?? command.detail}</ContextMenuShortcut>
			)}
		</ContextMenuItem>
	);
	const groupItems = (groups: readonly WorkbenchActionMenuGroup[]) =>
		groups.map((group, index) => (
			<React.Fragment key={group.id}>
				{index === 0 ? null : <ContextMenuSeparator />}
				<ContextMenuGroup>
					{group.label === undefined ? null : <ContextMenuLabel>{group.label}</ContextMenuLabel>}
					{group.commands.map(commandItem)}
				</ContextMenuGroup>
			</React.Fragment>
		));
	return (
		<>
			{entries.map((entry) => {
				switch (entry.kind) {
					case 'command':
						return commandItem(entry);
					case 'group':
						return (
							<ContextMenuGroup key={entry.id}>
								{entry.label === undefined ? null : (
									<ContextMenuLabel>{entry.label}</ContextMenuLabel>
								)}
								{entry.commands.map(commandItem)}
							</ContextMenuGroup>
						);
					case 'choice':
						return (
							<ContextMenuSub key={entry.id}>
								<ContextMenuSubTrigger>
									<ProductIcon name={entry.icon} size='menu-leading' />
									{entry.label}
								</ContextMenuSubTrigger>
								<ContextMenuSubContent aria-label={entry.label}>
									<ContextMenuRadioGroup value={entry.value}>
										{entry.options.map((option) => (
											<ContextMenuRadioItem
												key={option.id}
												closeOnClick
												value={option.id}
												onClick={option.onSelect}
											>
												{option.label}
											</ContextMenuRadioItem>
										))}
									</ContextMenuRadioGroup>
								</ContextMenuSubContent>
							</ContextMenuSub>
						);
					case 'separator':
						return <ContextMenuSeparator key={entry.id} />;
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
								menu='context'
								renderGroups={groupItems}
							/>
						);
					case 'submenu':
						return (
							<ContextMenuSub key={entry.id} onOpenChange={entry.onOpenChange}>
								<ContextMenuSubTrigger>
									<ProductIcon name={entry.icon} size='menu-leading' />
									{entry.label}
								</ContextMenuSubTrigger>
								<ContextMenuSubContent>
									{entry.groups.map((group) => (
										<ContextMenuGroup key={group.id}>
											{group.label === undefined ? null : (
												<ContextMenuLabel>{group.label}</ContextMenuLabel>
											)}
											{group.commands.map(commandItem)}
										</ContextMenuGroup>
									))}
								</ContextMenuSubContent>
							</ContextMenuSub>
						);
				}
			})}
		</>
	);
}
