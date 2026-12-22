import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './WebPageGrip.module.css';

interface WebPageGripProps extends Pick<
	React.DOMAttributes<HTMLElement>,
	'onClick' | 'onMouseDown' | 'onPointerDown'
> {
	/** Whether its drag is under way, over which its tooltip would lie. */
	readonly dragging: boolean;
}

/**
 * The grip at the start of a page's address bar, which drags the page to another place of the
 * Workspace. It is the pointer's alone: from the keyboard, the bar's buttons and `⋯` move the page.
 */
export function WebPageGrip({
	dragging,
	onClick,
	onMouseDown,
	onPointerDown,
}: WebPageGripProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<Tooltip disabled={dragging}>
			<TooltipTrigger
				render={
					<span
						aria-hidden='true'
						className={styles['grip']}
						data-slot='web-page-grip'
						onClick={onClick}
						onMouseDown={onMouseDown}
						onPointerDown={onPointerDown}
					/>
				}
			>
				<ProductIcon name='gripper' />
			</TooltipTrigger>
			{/* Above the bar, since what covers the page makes it a still. */}
			<TooltipContent side='top'>{intl.formatMessage(webPageMessages.drag)}</TooltipContent>
		</Tooltip>
	);
}
