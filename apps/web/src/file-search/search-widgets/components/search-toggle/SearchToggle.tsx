import {
	Kbd,
	ProductIcon,
	Toggle,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode, Ref } from 'react';

import styles from './SearchToggle.module.css';

interface SearchToggleProps {
	/** Fits a pattern box, which is shorter than the search box. */
	readonly compact?: boolean | undefined;
	/** Takes no press, though it takes focus, as VS Code's disabled toggle does. */
	readonly disabled?: boolean | undefined;
	readonly icon: ProductIconName;
	/** The toggle's key, which its tooltip shows; none for a toggle without one. */
	readonly keyLabel?: string | undefined;
	readonly label: string;
	readonly onPressedChange: (pressed: boolean, event: Event) => void;
	readonly pressed: boolean;
	readonly toggleRef?: Ref<HTMLButtonElement> | undefined;
}

/** A toggle inside the end of one of VS Code's search boxes, or after it. */
export function SearchToggle({
	compact = false,
	disabled = false,
	icon,
	keyLabel,
	label,
	onPressedChange,
	pressed,
	toggleRef,
}: SearchToggleProps): ReactNode {
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Toggle
						aria-disabled={disabled ? true : undefined}
						aria-label={label}
						className={styles['root']}
						data-compact={compact ? '' : undefined}
						onPressedChange={(next, details) => {
							if (!disabled) onPressedChange(next, details.event);
						}}
						pressed={pressed}
						ref={toggleRef}
						size='sm'
						variant='default'
					/>
				}
			>
				<ProductIcon name={icon} />
			</TooltipTrigger>
			<TooltipContent side='bottom'>
				{label}
				{keyLabel === undefined ? null : <Kbd>{keyLabel}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}
