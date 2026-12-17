import { useOrchbeeIntl, webPageMessages } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './WebPageSandboxWarning.module.css';

interface WebPageSandboxWarningProps {
	readonly onDismiss: () => void;
}

/**
 * The line above a page while Chromium's sandbox does not contain the pages, as where the system
 * refuses it: what that means for the sites the person opens, until they dismiss it.
 */
export function WebPageSandboxWarning({ onDismiss }: WebPageSandboxWarningProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const dismiss = intl.formatMessage(webPageMessages.sandboxWarningDismiss);
	return (
		<div className={styles['root']} data-slot='web-page-sandbox-warning'>
			<ProductIcon name='warning' />
			<span className={styles['text']}>{intl.formatMessage(webPageMessages.sandboxWarning)}</span>
			<Tooltip>
				<TooltipTrigger
					render={
						<Button aria-label={dismiss} size='icon-xs' variant='ghost' onClick={onDismiss} />
					}
				>
					<ProductIcon name='close' />
				</TooltipTrigger>
				{/* Above the line, since what covers the page makes it a still. */}
				<TooltipContent side='top'>{dismiss}</TooltipContent>
			</Tooltip>
		</div>
	);
}
