import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import { ViewSectionMenuTool } from '../../../view-section';
import type { SourceControlMenuGroup } from '../../types/source-control-menu';
import { ScmMenuGroups } from '../scm-menu-groups/ScmMenuGroups';

interface ScmChangesMenuProps {
	/** The menu's groups, resolved when it opens. */
	readonly groups: () => readonly SourceControlMenuGroup[];
}

/** A title's More Actions menu, VS Code's `...`. */
export function ScmChangesMenu({ groups }: ScmChangesMenuProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<ViewSectionMenuTool
			icon='ellipsis'
			label={intl.formatMessage(sourceControlMessages.moreActions)}
			menu={(choose) => <ScmMenuGroups choose={choose} groups={groups()} menu='dropdown' />}
		/>
	);
}
