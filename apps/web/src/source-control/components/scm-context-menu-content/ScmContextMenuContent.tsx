import { ContextMenuContent } from '@orchbee/ui/components';
import * as React from 'react';

import type { ScmTreeMenu } from '../../hooks/useScmTreeMenu';
import { ScmMenuGroups } from '../scm-menu-groups/ScmMenuGroups';
import styles from './ScmContextMenuContent.module.css';

interface ScmContextMenuContentProps {
	readonly menu: ScmTreeMenu;
}

/** A Source Control context menu. */
export function ScmContextMenuContent({ menu }: ScmContextMenuContentProps): React.ReactNode {
	return (
		<ContextMenuContent className={styles['menu']} finalFocus={menu.finalFocus}>
			<ScmMenuGroups choose={menu.choose} groups={menu.groups} menu='context' />
		</ContextMenuContent>
	);
}
