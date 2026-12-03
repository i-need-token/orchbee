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
import { WorkbenchActionMenuSearchList } from '../workbench-action-menu-search-list/WorkbenchActionMenuSearchList';
import { WorkbenchActionMenuSearchSubmenu } from '../workbench-action-menu-search-submenu/WorkbenchActionMenuSearchSubmenu';

interface WorkbenchActionDropdownMenuContentProps {
	readonly align?: 'end' | 'start';
	readonly alignOffset?: number | undefined;
	readonly entries: readonly WorkbenchActionMenuEntry[];
	readonly finalFocus?: React.ComponentProps<typeof DropdownMenuContent>['finalFocus'];
	readonly side?: 'bottom' | 'right' | 'top';
	readonly sideOffset?: number | undefined;
}

export function WorkbenchActionDropdownMenuContent({
	align = 'end',
	alignOffset,
	entries,
	finalFocus,
	side = 'bottom',
	sideOffset,
}: WorkbenchActionDropdownMenuContentProps): React.ReactNode {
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
	const groupItems = (groups: readonly WorkbenchActionMenuGroup[]) =>
		groups.map((group, index) => (
			<React.Fragment key={group.id}>
				{index === 0 ? null : <DropdownMenuSeparator />}
				<DropdownMenuGroup>
					{group.label === undefined ? null : <DropdownMenuLabel>{group.label}</DropdownMenuLabel>}
					{group.commands.map(commandItem)}
				</DropdownMenuGroup>
			</React.Fragment>
		));
	return (
		<DropdownMenuContent
			align={align}
			alignOffset={alignOffset}
			finalFocus={finalFocus}
			side={side}
			sideOffset={sideOffset}
		>
			{entries.map((entry) => {
				switch (entry.kind) {
					case 'command':
						return commandItem(entry);
					case 'group':
						return (
							<DropdownMenuGroup key={entry.id}>
								{entry.label === undefined ? null : (
									<DropdownMenuLabel>{entry.label}</DropdownMenuLabel>
								)}
								{entry.commands.map(commandItem)}
							</DropdownMenuGroup>
						);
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
								<DropdownMenuSubContent>
									{entry.groups.map((group) => (
										<DropdownMenuGroup key={group.id}>
											{group.label === undefined ? null : (
												<DropdownMenuLabel>{group.label}</DropdownMenuLabel>
											)}
											{group.commands.map(commandItem)}
										</DropdownMenuGroup>
									))}
								</DropdownMenuSubContent>
							</DropdownMenuSub>
						);
				}
			})}
		</DropdownMenuContent>
	);
}
