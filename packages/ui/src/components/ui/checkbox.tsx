'use client';

import { Checkbox as CheckboxPrimitive } from '@base-ui/react/checkbox';

import { cn } from '#lib';

import { ProductIcon } from '../../product-icon';

/*
 * Orchbee adaptation: an empty box is the stronger hairline on whatever it stands on, so its edge can
 * be seen, and a checked one takes the action's color. The focus line keeps outside the box in both
 * states: it can't be seen on the fill, and would move as Space checks the box.
 */
function Checkbox({ className, indeterminate, ...props }: CheckboxPrimitive.Root.Props) {
	return (
		<CheckboxPrimitive.Root
			data-slot='checkbox'
			className={cn(
				'peer relative flex size-4 shrink-0 items-center justify-center rounded-(--ob-ref-radius-sm) border border-(--ob-sys-color-border-strong) transition-[background-color,border-color] duration-(--ob-sys-motion-duration-fast) ease-(--ob-sys-motion-easing-standard) group-has-disabled/field:opacity-50 after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:outline-offset-2 aria-invalid:border-destructive data-checked:border-primary data-checked:bg-primary data-checked:text-primary-foreground data-disabled:pointer-events-none data-disabled:opacity-50 data-indeterminate:border-primary data-indeterminate:bg-primary data-indeterminate:text-primary-foreground data-unchecked:hover:bg-(--ob-sys-color-surface-hovered)',
				className,
			)}
			indeterminate={indeterminate}
			{...props}
		>
			<CheckboxPrimitive.Indicator
				data-slot='checkbox-indicator'
				className='grid place-content-center text-current'
			>
				<ProductIcon name={indeterminate === true ? 'remove' : 'check'} />
			</CheckboxPrimitive.Indicator>
		</CheckboxPrimitive.Root>
	);
}

export { Checkbox };
