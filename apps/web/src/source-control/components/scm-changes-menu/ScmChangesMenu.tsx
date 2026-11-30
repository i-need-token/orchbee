import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuTrigger,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import type { SourceControlMenuGroup } from '../../types/source-control-menu';
import { ScmMenuGroups } from '../scm-menu-groups/ScmMenuGroups';
import styles from './ScmChangesMenu.module.css';

interface ScmChangesMenuProps {
	/** The menu's groups, resolved when it opens. */
	readonly groups: () => readonly SourceControlMenuGroup[];
}

/** The Changes title's More Actions menu, VS Code's `...`. */
export function ScmChangesMenu({ groups }: ScmChangesMenuProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [open, setOpen] = React.useState(false);
	const label = intl.formatMessage(sourceControlMessages.moreActions);
	return (
		<DropdownMenu open={open} onOpenChange={setOpen}>
			<Tooltip>
				<TooltipTrigger
					render={
						<DropdownMenuTrigger
							render={<button aria-label={label} className={styles['trigger']} type='button' />}
						/>
					}
				>
					<ProductIcon name='ellipsis' size='section-action' />
				</TooltipTrigger>
				<TooltipContent side='bottom'>{label}</TooltipContent>
			</Tooltip>
			{open ? (
				<DropdownMenuContent align='end'>
					<ScmMenuGroups groups={groups()} menu='dropdown' />
				</DropdownMenuContent>
			) : null}
		</DropdownMenu>
	);
}
