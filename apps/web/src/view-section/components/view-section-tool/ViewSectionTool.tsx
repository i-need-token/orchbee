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
}

/** One of a section header's title Actions: its icon, its name as the tooltip. */
export function ViewSectionTool({
	disabled = false,
	icon,
	label,
	onPress,
}: ViewSectionToolProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-label={label}
						className={styles['tool']}
						disabled={disabled}
						type='button'
						onClick={onPress}
					/>
				}
			>
				<ProductIcon name={icon} size='section-action' />
			</TooltipTrigger>
			<TooltipContent side='bottom'>{label}</TooltipContent>
		</Tooltip>
	);
}
