import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './CardAction.module.css';

interface CardActionProps {
	readonly icon: ProductIconName;
	/** What it does, which its tooltip says. */
	readonly label: string;
	readonly onPress: () => void;
}

/** What a card or the window of changes can do, as an icon at the end of its head. */
export function CardAction({ icon, label, onPress }: CardActionProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						className={styles['root']}
						size='icon-xs'
						variant='ghost'
						onClick={onPress}
					/>
				}
			>
				<ProductIcon name={icon} />
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}
