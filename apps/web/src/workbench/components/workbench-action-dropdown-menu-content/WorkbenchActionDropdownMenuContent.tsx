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
import type * as React from 'react';

import type {
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuEntry,
} from '../../types/workbench-action-menu';
import { WorkbenchActionMenuSearchList } from '../workbench-action-menu-search-list/WorkbenchActionMenuSearchList';

interface WorkbenchActionDropdownMenuContentProps {
	readonly align?: 'end' | 'start';
	readonly alignOffset?: number | undefined;
	readonly entries: readonly WorkbenchActionMenuEntry[];
	readonly finalFocus?: React.ComponentProps<typeof DropdownMenuContent>['finalFocus'];
	readonly side?: 'bottom' | 'right';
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
					case 'search-submenu':
						return (
							<DropdownMenuSub key={entry.id}>
								<DropdownMenuSubTrigger>
									<ProductIcon name={entry.icon} size='menu-leading' />
									{entry.label}
								</DropdownMenuSubTrigger>
								<DropdownMenuSubContent>
									<WorkbenchActionMenuSearchList entry={entry} renderCommand={commandItem} />
								</DropdownMenuSubContent>
							</DropdownMenuSub>
						);
					case 'submenu':
						return (
							<DropdownMenuSub key={entry.id}>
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
