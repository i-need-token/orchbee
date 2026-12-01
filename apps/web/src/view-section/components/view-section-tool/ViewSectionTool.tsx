import {
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './ViewSectionTool.module.css';

interface ViewSectionToolProps {
	readonly disabled?: boolean | undefined;
	readonly icon: ProductIconName;
	/** The button's name and tooltip. */
	readonly label: string;
	readonly onPress: () => void;
	/** What shows beside the icon, such as what the tool last picked. */
	readonly text?: string | undefined;
}

/**
 * One of a section header's title Actions: its icon, its name as the tooltip. One that disables while
 * its Action runs keeps the focus it holds.
 */
export function ViewSectionTool({
	disabled = false,
	icon,
	label,
	onPress,
	text,
}: ViewSectionToolProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-disabled={disabled ? true : undefined}
						aria-label={label}
						className={styles['tool']}
						data-text={text === undefined ? undefined : ''}
						type='button'
						onClick={disabled ? undefined : onPress}
					/>
				}
			>
				<ProductIcon name={icon} size='section-action' />
				{text === undefined ? null : <span className={styles['text']}>{text}</span>}
			</TooltipTrigger>
			<TooltipContent side='bottom'>{label}</TooltipContent>
		</Tooltip>
	);
}
