import {
	ContextMenuCheckboxItem,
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
	WorkbenchActionContextMenuEntry,
	WorkbenchActionMenuCommand,
	WorkbenchActionMenuGroup,
} from '../../types/workbench-action-menu';
import { WorkbenchActionMenuColumnsGroup } from '../workbench-action-menu-columns-group/WorkbenchActionMenuColumnsGroup';
import { WorkbenchActionMenuSearchList } from '../workbench-action-menu-search-list/WorkbenchActionMenuSearchList';
import { WorkbenchActionMenuSearchSubmenu } from '../workbench-action-menu-search-submenu/WorkbenchActionMenuSearchSubmenu';
import styles from './WorkbenchActionContextMenuItems.module.css';

interface WorkbenchActionContextMenuItemsProps {
	/** The rows, or what reads them whenever the menu draws. */
	readonly entries:
		| readonly WorkbenchActionContextMenuEntry[]
		| (() => readonly WorkbenchActionContextMenuEntry[]);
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
			aria-label={command.accessibleLabel}
			className={command.note === undefined ? undefined : styles['explained']}
			disabled={command.disabled}
			variant={command.destructive === true ? 'destructive' : 'default'}
			onClick={command.onSelect}
		>
			{command.leadingMark ?? <ProductIcon name={command.icon} size='menu-leading' />}
			{command.note === undefined ? (
				<span className={styles['label']} data-menu-whole={command.whole === true ? '' : undefined}>
					{command.label}
				</span>
			) : (
				<span className={styles['words']} data-menu-whole={command.whole === true ? '' : undefined}>
					<span className={styles['label']}>{command.label}</span>
					<span className={styles['note']}>{command.note}</span>
				</span>
			)}
			{command.external === true ? (
				<ContextMenuShortcut className={styles['external']}>
					<ProductIcon name='arrow-up-right' />
				</ContextMenuShortcut>
			) : null}
			{(command.shortcut ?? command.detail) === undefined ? null : (
				<ContextMenuShortcut
					className={styles[command.shortcut === undefined ? 'detail' : 'trailing']}
				>
					{command.shortcut ?? command.detail}
				</ContextMenuShortcut>
			)}
		</ContextMenuItem>
	);
	const groupItem = (group: WorkbenchActionMenuGroup) =>
		group.columns === undefined ? (
			<ContextMenuGroup key={group.id} aria-label={group.accessibleLabel}>
				{group.label === undefined ? null : <ContextMenuLabel>{group.label}</ContextMenuLabel>}
				{group.commands.map(commandItem)}
			</ContextMenuGroup>
		) : (
			<WorkbenchActionMenuColumnsGroup
				key={group.id}
				columns={group.columns}
				group={group}
				menu='context'
			/>
		);
	const groupItems = (groups: readonly WorkbenchActionMenuGroup[]) =>
		groups.map((group, index) => (
			<React.Fragment key={group.id}>
				{index === 0 ? null : <ContextMenuSeparator />}
				{groupItem(group)}
			</React.Fragment>
		));
	const rows = typeof entries === 'function' ? entries() : entries;
	return (
		<>
			{rows.map((entry) => {
				switch (entry.kind) {
					case 'command':
						return commandItem(entry);
					case 'check':
						return (
							<ContextMenuCheckboxItem
								key={entry.id}
								checked={entry.checked}
								closeOnClick
								onCheckedChange={entry.onToggle}
							>
								<ProductIcon name={entry.icon} size='menu-leading' />
								<span className={styles['label']}>{entry.label}</span>
							</ContextMenuCheckboxItem>
						);
					case 'group':
						return groupItem(entry);
					case 'choice':
						return (
							<ContextMenuSub key={entry.id}>
								<ContextMenuSubTrigger>
									<ProductIcon name={entry.icon} size='menu-leading' />
									<span className={styles['label']}>{entry.label}</span>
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
					case 'checks':
						return (
							<ContextMenuSub key={entry.id}>
								<ContextMenuSubTrigger>
									<ProductIcon name={entry.icon} size='menu-leading' />
									<span className={styles['label']}>{entry.label}</span>
								</ContextMenuSubTrigger>
								<ContextMenuSubContent aria-label={entry.label}>
									{entry.checks.map((check) => (
										<ContextMenuCheckboxItem
											key={check.id}
											checked={check.checked}
											onCheckedChange={check.onToggle}
										>
											{check.label}
										</ContextMenuCheckboxItem>
									))}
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
					case 'menu':
						return (
							<ContextMenuSub key={entry.id} onOpenChange={entry.onOpenChange}>
								<ContextMenuSubTrigger>
									<ProductIcon name={entry.icon} size='menu-leading' />
									<span className={styles['label']}>{entry.label}</span>
								</ContextMenuSubTrigger>
								<ContextMenuSubContent aria-label={entry.label}>
									{entry.live === true ? (
										<WorkbenchActionContextMenuItems entries={entry.entries} />
									) : (
										<NestedMenuItems read={entry.entries} />
									)}
								</ContextMenuSubContent>
							</ContextMenuSub>
						);
					case 'submenu':
						return (
							<ContextMenuSub key={entry.id} onOpenChange={entry.onOpenChange}>
								<ContextMenuSubTrigger>
									<ProductIcon name={entry.icon} size='menu-leading' />
									<span
										className={styles['label']}
										data-menu-whole={entry.whole === true ? '' : undefined}
									>
										{entry.label}
									</span>
								</ContextMenuSubTrigger>
								<ContextMenuSubContent className={styles['menu']}>
									{groupItems(entry.groups)}
								</ContextMenuSubContent>
							</ContextMenuSub>
						);
				}
			})}
		</>
	);
}

/** The rows of a menu within the menu, read as it opens. */
function NestedMenuItems({
	read,
}: {
	readonly read: () => readonly WorkbenchActionContextMenuEntry[];
}): React.ReactNode {
	const [entries] = React.useState(read);
	return <WorkbenchActionContextMenuItems entries={entries} />;
}
