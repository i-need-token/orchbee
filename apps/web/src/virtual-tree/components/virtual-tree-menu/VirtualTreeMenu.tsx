import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuGroup,
	ContextMenuItem,
	ContextMenuSeparator,
	ContextMenuShortcut,
	ContextMenuTrigger,
} from '@orchbee/ui/components';
import { Fragment, type ReactNode } from 'react';

import type { VirtualTreeMenuState } from '../../hooks/useVirtualTreeMenu';
import styles from './VirtualTreeMenu.module.css';

interface VirtualTreeMenuProps<K, T> {
	/** The tree, which hands its requests to the menu's `onTreeContextMenu`. */
	readonly children: ReactNode;
	readonly menu: VirtualTreeMenuState<K, T>;
}

/**
 * A tree with its context menu as VS Code draws it: rows of text without icons, each with its keys,
 * in groups with a separator between each two. It fills its container, and the menu opens over the
 * file overlay, which may lie under where it opens.
 */
export function VirtualTreeMenu<K, T>({ children, menu }: VirtualTreeMenuProps<K, T>): ReactNode {
	const { choose, finalFocus, groups, onTriggerContextMenu } = menu;
	return (
		<ContextMenu>
			<ContextMenuTrigger className={styles['trigger']} onContextMenu={onTriggerContextMenu}>
				{children}
			</ContextMenuTrigger>
			{groups.length === 0 ? null : (
				<ContextMenuContent finalFocus={finalFocus} positionerClassName={styles['layer']}>
					{groups.map((group, index) => (
						<Fragment key={group[0]?.id ?? index}>
							{index > 0 ? <ContextMenuSeparator /> : null}
							<ContextMenuGroup>
								{group.map((item) => (
									<ContextMenuItem
										key={item.id}
										disabled={item.disabled}
										onClick={() => choose(item)}
									>
										{item.label}
										{item.shortcut === undefined ? null : (
											<ContextMenuShortcut>{item.shortcut}</ContextMenuShortcut>
										)}
									</ContextMenuItem>
								))}
							</ContextMenuGroup>
						</Fragment>
					))}
				</ContextMenuContent>
			)}
		</ContextMenu>
	);
}
