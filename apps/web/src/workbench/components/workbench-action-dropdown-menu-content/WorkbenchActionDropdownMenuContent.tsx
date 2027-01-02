import {
	DropdownMenuCheckboxItem,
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
import { useMemoizedFn } from '@orchbee/foundation/react';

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
	/** What a menu that opens without a trigger stands by, as one a finished pick opens. */
	readonly anchor?: React.ComponentProps<typeof DropdownMenuContent>['anchor'];
	readonly entries: DropdownMenuEntriesProps['entries'];
	readonly finalFocus?: React.ComponentProps<typeof DropdownMenuContent>['finalFocus'];
	/**
	 * Whether opening highlights the first row that can be chosen, as a menu the keyboard opens from
	 * its trigger does, for a menu a key opens with no trigger to press.
	 */
	readonly highlightFirst?: boolean | undefined;
	/** A file menu's rows, before `entries` and apart from them. */
	readonly leading?: React.ReactNode;
	readonly side?: 'bottom' | 'right' | 'top';
	readonly sideOffset?: number | undefined;
}

export function WorkbenchActionDropdownMenuContent({
	align = 'end',
	alignOffset,
	anchor,
	entries,
	finalFocus,
	highlightFirst = false,
	leading = null,
	side = 'bottom',
	sideOffset,
}: WorkbenchActionDropdownMenuContentProps): React.ReactNode {
	// The popup's own first focus runs in the frame after it mounts, so the first row takes the
	// keyboard in the frame after that, which highlights it, unless a row already has it.
	const attachPopup = useMemoizedFn((popup: HTMLDivElement | null) => {
		const view = popup?.ownerDocument.defaultView;
		if (!highlightFirst || popup === null || view === null || view === undefined) return;
		view.requestAnimationFrame(() => {
			view.requestAnimationFrame(() => {
				const focused = popup.ownerDocument.activeElement;
				if (!popup.isConnected || (focused !== popup && popup.contains(focused))) return;
				popup.querySelector<HTMLElement>('[role="menuitem"]:not([data-disabled])')?.focus();
			});
		});
	});
	return (
		<DropdownMenuContent
			align={align}
			alignOffset={alignOffset}
			anchor={anchor}
			className={styles[leading === null ? 'menu' : 'led']}
			finalFocus={finalFocus}
			ref={attachPopup}
			side={side}
			sideOffset={sideOffset}
		>
			{leading}
			{leading === null || (typeof entries !== 'function' && entries.length === 0) ? null : (
				<DropdownMenuSeparator />
			)}
			<DropdownMenuEntries entries={entries} />
		</DropdownMenuContent>
	);
}

interface DropdownMenuEntriesProps {
	/** The rows, or what reads them whenever the menu draws, which a closed menu never does. */
	readonly entries:
		| readonly WorkbenchActionMenuEntry[]
		| (() => readonly WorkbenchActionMenuEntry[]);
}

/** A dropdown menu's rows, the menu's own or those of a menu within it. */
function DropdownMenuEntries({ entries }: DropdownMenuEntriesProps): React.ReactNode {
	const commandItem = (command: WorkbenchActionMenuCommand) => (
		<DropdownMenuItem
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
				<DropdownMenuShortcut className={styles['external']}>
					<ProductIcon name='arrow-up-right' />
				</DropdownMenuShortcut>
			) : null}
			{(command.shortcut ?? command.detail) === undefined ? null : (
				<DropdownMenuShortcut
					className={styles[command.shortcut === undefined ? 'detail' : 'trailing']}
				>
					{command.shortcut ?? command.detail}
				</DropdownMenuShortcut>
			)}
		</DropdownMenuItem>
	);
	const groupItem = (group: WorkbenchActionMenuGroup) =>
		group.columns === undefined ? (
			<DropdownMenuGroup key={group.id} aria-label={group.accessibleLabel}>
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
	const rows = typeof entries === 'function' ? entries() : entries;
	return (
		<>
			{rows.map((entry) => {
				switch (entry.kind) {
					case 'command':
						return commandItem(entry);
					case 'check':
						return (
							<DropdownMenuCheckboxItem
								key={entry.id}
								checked={entry.checked}
								closeOnClick
								onCheckedChange={entry.onToggle}
							>
								<ProductIcon name={entry.icon} size='menu-leading' />
								<span className={styles['label']}>{entry.label}</span>
							</DropdownMenuCheckboxItem>
						);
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
					case 'menu':
						return (
							<DropdownMenuSub key={entry.id} onOpenChange={entry.onOpenChange}>
								<DropdownMenuSubTrigger>
									<ProductIcon name={entry.icon} size='menu-leading' />
									<span className={styles['label']}>{entry.label}</span>
								</DropdownMenuSubTrigger>
								<DropdownMenuSubContent aria-label={entry.label}>
									{entry.live === true ? (
										<DropdownMenuEntries entries={entry.entries} />
									) : (
										<NestedMenuEntries read={entry.entries} />
									)}
								</DropdownMenuSubContent>
							</DropdownMenuSub>
						);
					case 'submenu':
						return (
							<DropdownMenuSub key={entry.id} onOpenChange={entry.onOpenChange}>
								<DropdownMenuSubTrigger>
									<ProductIcon name={entry.icon} size='menu-leading' />
									<span
										className={styles['label']}
										data-menu-whole={entry.whole === true ? '' : undefined}
									>
										{entry.label}
									</span>
								</DropdownMenuSubTrigger>
								<DropdownMenuSubContent className={styles['menu']}>
									{groupItems(entry.groups)}
								</DropdownMenuSubContent>
							</DropdownMenuSub>
						);
				}
			})}
		</>
	);
}

/** The rows of a menu within the menu, read as it opens. */
function NestedMenuEntries({
	read,
}: {
	readonly read: () => readonly WorkbenchActionMenuEntry[];
}): React.ReactNode {
	const [entries] = React.useState(read);
	return <DropdownMenuEntries entries={entries} />;
}
