import { ContextMenuContent } from '@orchbee/ui/components';
import * as React from 'react';

import type { SourceControlMenuGroup } from '../../types/source-control-menu';
import { ScmMenuGroups } from '../scm-menu-groups/ScmMenuGroups';

interface ScmContextMenuContentProps {
	/** Where the focus goes when the menu closes: the tree it opened over. */
	readonly finalFocus: React.RefObject<HTMLElement | null>;
	readonly groups: readonly SourceControlMenuGroup[];
}

/** A Source Control context menu. */
export function ScmContextMenuContent({
	finalFocus,
	groups,
}: ScmContextMenuContentProps): React.ReactNode {
	return (
		<ContextMenuContent finalFocus={finalFocus}>
			<ScmMenuGroups groups={groups} menu='context' />
		</ContextMenuContent>
	);
}
