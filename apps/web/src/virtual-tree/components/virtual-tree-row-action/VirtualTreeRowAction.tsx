import {
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './VirtualTreeRowAction.module.css';

interface VirtualTreeRowActionProps {
	readonly icon: ProductIconName;
	/** The button's name and tooltip. */
	readonly label: string;
	readonly onRun: () => void;
}

/**
 * One of a row's inline buttons, VS Code's action item in a tree row: its icon, its name as the
 * tooltip. The row decides when it shows; Tab moves from the tree to the first of the focused row's,
 * and the tree leaves a press on it to the button. A click leaves focus where it was, as VS Code's
 * action items do, so a question the button asks gives it back there even when the button's row is
 * gone by then.
 */
export function VirtualTreeRowAction({ icon, label, onRun }: VirtualTreeRowActionProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-label={label}
						className={styles['action']}
						tabIndex={0}
						type='button'
						onClick={onRun}
						onMouseDown={(event) => event.preventDefault()}
					/>
				}
			>
				<ProductIcon name={icon} size='section-action' />
			</TooltipTrigger>
			<TooltipContent side='bottom'>{label}</TooltipContent>
		</Tooltip>
	);
}
