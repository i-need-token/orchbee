'use client';

import { Toggle as TogglePrimitive } from '@base-ui/react/toggle';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '#lib';

/*
 * Orchbee adaptation: a toggle has the button's type, corners and heights, lights as a ghost button
 * does, and stands on the selected surface while it is on, where upstream's `bg-muted` is the
 * window ground's own color.
 */
const toggleVariants = cva(
	"group/toggle inline-flex items-center justify-center gap-1 rounded-md [font:var(--ob-sys-typography-control-sm)] whitespace-nowrap transition-[color,background-color,border-color] duration-(--ob-sys-motion-duration-fast) ease-(--ob-sys-motion-easing-standard) hover:bg-(--ob-sys-color-surface-hovered) hover:text-foreground disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive aria-pressed:bg-(--ob-sys-color-surface-selected) aria-pressed:hover:bg-(--ob-sys-color-surface-selected-hover) [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
	{
		variants: {
			variant: {
				default: 'bg-transparent',
				outline: 'border border-border bg-transparent',
			},
			size: {
				default: 'h-8 min-w-8 px-2.5',
				sm: 'h-7 min-w-7 px-2.5',
				lg: 'h-9 min-w-9 px-2.5',
				/* Orchbee adaptation: the tile at a field's end, its sign quiet until it is on. */
				'icon-xs':
					'size-6 min-w-6 rounded-sm text-(--ob-sys-color-icon-secondary) aria-pressed:text-foreground',
			},
		},
		defaultVariants: {
			variant: 'default',
			size: 'default',
		},
	},
);

function Toggle({
	className,
	variant = 'default',
	size = 'default',
	...props
}: TogglePrimitive.Props & VariantProps<typeof toggleVariants>) {
	return (
		<TogglePrimitive
			data-slot='toggle'
			className={cn(toggleVariants({ variant, size, className }))}
			{...props}
		/>
	);
}

export { Toggle };
