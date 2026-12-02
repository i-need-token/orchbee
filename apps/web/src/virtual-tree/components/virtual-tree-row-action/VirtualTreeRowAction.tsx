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
	/** Whether the button is held back, as VS Code's action item while its command cannot run. */
	readonly disabled?: boolean | undefined;
	readonly icon: ProductIconName;
	/** The button's name and tooltip. */
	readonly label: string;
	readonly onRun: () => void;
	/** What shows in the icon's place until the pointer is over the row, such as an unsaved file's dot. */
	readonly restIcon?: ProductIconName | undefined;
}

/**
 * One of a row's inline buttons, VS Code's action item in a tree row: its icon, its name as the
 * tooltip. The row decides when it shows; Tab moves from the tree to the first of the focused row's,
 * and the tree leaves a press on it to the button. A click leaves focus where it was, as VS Code's
 * action items do, so a question the button asks gives it back there even when the button's row is
 * gone by then.
 */
export function VirtualTreeRowAction({
	disabled = false,
	icon,
	label,
	onRun,
	restIcon,
}: VirtualTreeRowActionProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<button
						aria-disabled={disabled ? true : undefined}
						aria-label={label}
						className={styles['action']}
						tabIndex={0}
						type='button'
						onClick={disabled ? undefined : onRun}
						onMouseDown={(event) => event.preventDefault()}
					/>
				}
			>
				{restIcon === undefined ? null : (
					<span className={styles['rest']}>
						<ProductIcon name={restIcon} size='section-action' />
					</span>
				)}
				<span className={styles['icon']}>
					<ProductIcon name={icon} size='section-action' />
				</span>
			</TooltipTrigger>
			<TooltipContent side='bottom'>{label}</TooltipContent>
		</Tooltip>
	);
}
