import { ContextMenu, ContextMenuContent, ContextMenuTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GraphMenu } from '../../hooks/useGraphMenu';
import { GitGraphMenuGroups } from './components/git-graph-menu-groups/GitGraphMenuGroups';
import styles from './GitGraphMenu.module.css';

interface GitGraphMenuProps {
	/** The list, which says what the menu offers as it hears the request. */
	readonly children: ReactNode;
	readonly menu: GraphMenu;
}

/** A list with its context menu, which takes the list's place in the layout. */
export function GitGraphMenu({ children, menu }: GitGraphMenuProps): ReactNode {
	const { choose, finalFocus, groups, onOpenChange, onTriggerContextMenu, trigger } = menu;
	return (
		<ContextMenu onOpenChange={onOpenChange}>
			<ContextMenuTrigger
				className={styles['trigger']}
				ref={trigger}
				onContextMenu={onTriggerContextMenu}
			>
				{children}
			</ContextMenuTrigger>
			{groups.length === 0 ? null : (
				<ContextMenuContent className={styles['menu']} finalFocus={finalFocus}>
					<GitGraphMenuGroups choose={choose} groups={groups} menu='context' />
				</ContextMenuContent>
			)}
		</ContextMenu>
	);
}
