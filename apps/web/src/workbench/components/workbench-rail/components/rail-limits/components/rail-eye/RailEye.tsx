import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type * as React from 'react';

import styles from './RailEye.module.css';

interface RailEyeProps {
	/** Whether the rail shows what it is for. */
	readonly shown: boolean;
	/** Has the rail show it, or hide it. */
	readonly onShow: () => void;
}

/** Whether the rail shows a ring, and a press that changes that. */
export function RailEye({ onShow, shown }: RailEyeProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-label={intl.formatMessage(workbenchMessages.limitsShow)}
						aria-pressed={shown}
						className={styles['root']}
						type='button'
						onClick={onShow}
					/>
				}
			>
				<ProductIcon name={shown ? 'eye' : 'eye-closed'} />
			</TooltipTrigger>
			<TooltipContent side='top'>
				{intl.formatMessage(shown ? workbenchMessages.limitsHide : workbenchMessages.limitsShow)}
			</TooltipContent>
		</Tooltip>
	);
}
