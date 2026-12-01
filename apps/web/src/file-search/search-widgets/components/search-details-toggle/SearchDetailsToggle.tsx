import { fileSearchMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Kbd, ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './SearchDetailsToggle.module.css';

interface SearchDetailsToggleProps {
	/** Names what the toggle shows and hides. */
	readonly controls: string;
	/** The toggle's key, which its tooltip shows; none for a toggle without one. */
	readonly keyLabel?: string | undefined;
	readonly onToggle: () => void;
	readonly shown: boolean;
}

/** VS Code's Toggle Search Details, which shows files to include and files to exclude. */
export function SearchDetailsToggle({
	controls,
	keyLabel,
	onToggle,
	shown,
}: SearchDetailsToggleProps): ReactNode {
	const intl = useOrchbeeIntl();
	const label = intl.formatMessage(fileSearchMessages.viewToggleDetails);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-controls={controls}
						aria-expanded={shown}
						aria-label={label}
						className={styles['root']}
						type='button'
						onClick={onToggle}
					/>
				}
			>
				<ProductIcon name='ellipsis' />
			</TooltipTrigger>
			<TooltipContent side='bottom'>
				{label}
				{keyLabel === undefined ? null : <Kbd>{keyLabel}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}
