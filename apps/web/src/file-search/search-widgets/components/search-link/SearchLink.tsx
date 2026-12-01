import { Kbd, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './SearchLink.module.css';

interface SearchLinkProps {
	readonly children: ReactNode;
	/** The key of what the link does, which its tooltip shows; none for a link without one. */
	readonly keyLabel?: string | undefined;
	readonly onPress: () => void;
	/** The tooltip VS Code gives a link whose words do not say all it does. */
	readonly tooltip?: string | undefined;
}

/** A link in VS Code's search messages, inline in the sentence it ends. */
export function SearchLink({ children, keyLabel, onPress, tooltip }: SearchLinkProps): ReactNode {
	const link = (
		<button className={styles['root']} type='button' onClick={onPress}>
			{children}
		</button>
	);
	if (tooltip === undefined) return link;
	return (
		<Tooltip>
			<TooltipTrigger render={link} />
			<TooltipContent side='bottom'>
				{tooltip}
				{keyLabel === undefined ? null : <Kbd>{keyLabel}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}
