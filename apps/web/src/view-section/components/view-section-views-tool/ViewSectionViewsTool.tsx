import { fileBarMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	DropdownMenuCheckboxItem,
	DropdownMenuSub,
	DropdownMenuSubContent,
	DropdownMenuSubTrigger,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ViewSectionToggle } from '../../view-section-views';
import { ViewSectionMenuTool } from '../view-section-menu-tool/ViewSectionMenuTool';
import styles from './ViewSectionViewsTool.module.css';

interface ViewSectionViewsToolProps {
	readonly toggles: readonly ViewSectionToggle[];
}

/** VS Code's Views and More Actions of a container's title, whose submenu shows and hides its views. */
export function ViewSectionViewsTool({ toggles }: ViewSectionViewsToolProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<ViewSectionMenuTool
			icon='ellipsis'
			label={intl.formatMessage(fileBarMessages.viewsAndMoreActions)}
			menu={(choose) => (
				<DropdownMenuSub>
					<DropdownMenuSubTrigger>
						{intl.formatMessage(fileBarMessages.views)}
					</DropdownMenuSubTrigger>
					<DropdownMenuSubContent className={styles['menu']}>
						{toggles.map(({ checked, disabled, id, label, run }) => (
							<DropdownMenuCheckboxItem
								key={id}
								checked={checked}
								closeOnClick
								disabled={disabled}
								onClick={() => choose(run)}
							>
								{label}
							</DropdownMenuCheckboxItem>
						))}
					</DropdownMenuSubContent>
				</DropdownMenuSub>
			)}
		/>
	);
}
