import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type * as React from 'react';

import { ViewSectionMenuTool } from '../../../view-section';
import type { SourceControlMenuGroup } from '../../types/source-control-menu';
import { ScmMenuGroups } from '../scm-menu-groups/ScmMenuGroups';

interface ScmChangesMenuProps {
	/** The menu's groups, resolved when it opens. */
	readonly groups: () => readonly SourceControlMenuGroup[];
	/** The button's name, where it is not More Actions. */
	readonly label?: string | undefined;
}

/** A title's More Actions menu, VS Code's `...`. */
export function ScmChangesMenu({ groups, label }: ScmChangesMenuProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<ViewSectionMenuTool
			icon='ellipsis'
			label={label ?? intl.formatMessage(sourceControlMessages.moreActions)}
			menu={(choose) => <ScmMenuGroups choose={choose} groups={groups()} menu='dropdown' />}
		/>
	);
}
