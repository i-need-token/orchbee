import {
	Button,
	Kbd,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type * as React from 'react';

import { WORKBENCH_ACTION_IDS } from '../../../../../../../../actions/workbench-action-ids';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import styles from './PanelRestoreButton.module.css';

interface PanelRestoreButtonProps {
	readonly panelId: string;
	/** Where its name shows: above a page's bar, since what covers a page makes it a still. */
	readonly tooltipSide: 'bottom' | 'top';
	readonly view: WorkbenchPanelWorkspaceView;
}

/**
 * Restore, in the title bar of the Panel that is maximized, before its `⋯`: a maximized Panel looks as
 * a Tab's only Panel does, so this says that the others are out of sight and brings them back.
 */
export function PanelRestoreButton({
	panelId,
	tooltipSide,
	view,
}: PanelRestoreButtonProps): React.ReactNode {
	if (view.maximizedPanelId !== panelId) return null;
	const shortcut = view.shortcutLabelForAction(WORKBENCH_ACTION_IDS.toggleActivePanelMaximization);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={view.messages.restore}
						className={styles['root']}
						data-slot='workbench-panel-restore'
						size='icon-xs'
						variant='ghost'
						onClick={() => view.togglePanelMaximization(panelId, 'button')}
					/>
				}
			>
				<ProductIcon name='screen-normal' />
			</TooltipTrigger>
			<TooltipContent side={tooltipSide}>
				{view.messages.restore}
				{shortcut === undefined ? null : <Kbd>{shortcut}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}
