import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
} from '@orchbee/ui/components';
import { useState, type ReactNode, type RefObject } from 'react';

import { useMenuChoice } from '../../../../../view-section';
import type { GraphBranchOrder } from '../../../../model/graph-view-options';
import type { GraphMenuGroup } from '../../../../types/graph-menu';
import { GitGraphMenuGroups } from '../../../git-graph-menu/components/git-graph-menu-groups/GitGraphMenuGroups';
import { GitGraphTool } from '../../../git-graph-tool/GitGraphTool';
import styles from './GitGraphBranchMenu.module.css';

interface GitGraphBranchMenuProps {
	/** What can be done with all branches together, asked as the menu opens. */
	readonly actions: () => readonly GraphMenuGroup[];
	/** The list, which gets the keys once a row is chosen. */
	readonly list: RefObject<HTMLElement | null>;
	readonly onOrder: (order: GraphBranchOrder) => void;
	readonly order: GraphBranchOrder;
}

/** How the branches are sorted, and what can be done with all of them together. */
export function GitGraphBranchMenu({
	actions,
	list,
	onOrder,
	order,
}: GitGraphBranchMenuProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { choose, finalFocus } = useMenuChoice(list);
	const [groups, setGroups] = useState<readonly GraphMenuGroup[]>([]);
	return (
		<DropdownMenu
			onOpenChange={(open) => {
				if (open) setGroups(actions());
			}}
		>
			<GitGraphTool
				icon='ellipsis'
				label={intl.formatMessage(gitGraphMessages.branchesMenu)}
				opensMenu
			/>
			<DropdownMenuContent align='end' className={styles['menu']} finalFocus={finalFocus}>
				<DropdownMenuGroup>
					<DropdownMenuLabel>{intl.formatMessage(gitGraphMessages.branchesSort)}</DropdownMenuLabel>
					<DropdownMenuRadioGroup value={order}>
						<DropdownMenuRadioItem closeOnClick value='latest' onClick={() => onOrder('latest')}>
							{intl.formatMessage(gitGraphMessages.branchesLatest)}
						</DropdownMenuRadioItem>
						<DropdownMenuRadioItem closeOnClick value='name' onClick={() => onOrder('name')}>
							{intl.formatMessage(gitGraphMessages.branchesByName)}
						</DropdownMenuRadioItem>
					</DropdownMenuRadioGroup>
				</DropdownMenuGroup>
				{groups.length === 0 ? null : <DropdownMenuSeparator />}
				<GitGraphMenuGroups choose={choose} groups={groups} menu='dropdown' />
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
