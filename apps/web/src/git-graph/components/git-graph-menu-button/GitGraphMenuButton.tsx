import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@orchbee/ui/components';
import { useRef, useState, type ReactElement, type ReactNode } from 'react';

import { useMenuChoice } from '../../../view-section';
import type { GraphMenuGroup } from '../../types/graph-menu';
import { GitGraphMenuGroups } from '../git-graph-menu/components/git-graph-menu-groups/GitGraphMenuGroups';
import styles from './GitGraphMenuButton.module.css';

interface GitGraphMenuButtonProps {
	/** What the menu offers, asked as it opens. */
	readonly menu: () => readonly GraphMenuGroup[];
	/** The button that opens it. */
	readonly trigger: ReactElement;
}

/** A button that opens the menu a right-click opens on the same thing. */
export function GitGraphMenuButton({ menu, trigger }: GitGraphMenuButtonProps): ReactNode {
	const button = useRef<HTMLButtonElement>(null);
	const { choose, finalFocus } = useMenuChoice(button);
	const [groups, setGroups] = useState<readonly GraphMenuGroup[]>([]);
	return (
		<DropdownMenu
			onOpenChange={(open) => {
				if (open) setGroups(menu());
			}}
		>
			<DropdownMenuTrigger ref={button} render={trigger} />
			<DropdownMenuContent align='end' className={styles['menu']} finalFocus={finalFocus}>
				<GitGraphMenuGroups choose={choose} groups={groups} menu='dropdown' />
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
