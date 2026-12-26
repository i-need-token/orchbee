import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import styles from './TabCloseButton.module.css';
import type { MouseEvent, ReactNode } from 'react';

import { useTabCloseButton } from './hooks/useTabCloseButton';
import { useTabStripMessages } from '../../../../../../hooks/useTabStripMessages';

interface TabCloseButtonProps {
	tabTitle: string;
	/** Holds the button's name back while its Tab is dragged. */
	tooltipDisabled?: boolean | undefined;
	tooltipSide?: 'bottom' | 'right' | undefined;
	touchUi?: boolean;
	/** Draws the unsaved dot, which gives way to the close glyph under the pointer. */
	unsaved?: boolean;
	onClose: (event: MouseEvent<HTMLButtonElement>, pointerType: string) => void;
}

export function TabCloseButton(props: TabCloseButtonProps): ReactNode {
	const messages = useTabStripMessages();
	const view = useTabCloseButton(props);
	// The button names itself under the pointer, and its Tab's own tooltip gives way to it there.
	return (
		<Tooltip disabled={props.tooltipDisabled ?? false}>
			<TooltipTrigger
				render={
					<button
						type='button'
						className={styles['ct-tab__close']}
						aria-label={messages.closeTab}
						tabIndex={-1}
						onPointerDown={view.onPointerDown}
						onClick={view.onClick}
					/>
				}
			>
				<span className={styles['ct-tab__close-target']} data-tab-close-target=''>
					{props.unsaved === true ? (
						<>
							<span className={styles['ct-tab__close-unsaved']} data-tab-close-unsaved=''>
								<ProductIcon name='unsaved' />
							</span>
							<span className={styles['ct-tab__close-glyph']}>
								<ProductIcon name='close' />
							</span>
						</>
					) : (
						<ProductIcon name='close' />
					)}
				</span>
			</TooltipTrigger>
			<TooltipContent side={props.tooltipSide ?? 'bottom'}>{messages.closeTab}</TooltipContent>
		</Tooltip>
	);
}
