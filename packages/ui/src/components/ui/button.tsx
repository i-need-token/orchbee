import { Button as ButtonPrimitive } from '@base-ui/react/button';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '#lib';

/** What the pointer, a press and an open menu show on a button without a fill of its own. */
const WASH =
	'hover:bg-(--ob-sys-color-surface-hovered) active:bg-(--ob-sys-color-surface-pressed) aria-expanded:bg-(--ob-sys-color-surface-hovered)';

const HAIRLINE = `border-border text-foreground ${WASH}`;

/*
 * Orchbee adaptation: a button is set in the product's compact type at regular weight, with one
 * corner and one height for each size, and a press darkens it instead of moving it a pixel. Keyboard
 * focus is the line the base layer of `styles.css` draws inside every control's edge.
 */
const buttonVariants = cva(
	"group/button inline-flex shrink-0 items-center justify-center rounded-md border border-transparent [font:var(--ob-sys-typography-control-sm)] whitespace-nowrap transition-[color,background-color,border-color] duration-(--ob-sys-motion-duration-fast) ease-(--ob-sys-motion-easing-standard) select-none disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
	{
		variants: {
			variant: {
				/*
				 * Orchbee adaptation: primary buttons use the contrast-gated primary action hover and
				 * pressed shifts (`--ob-sys-color-action-primary-{hover,pressed}`) rather than flat
				 * `bg-primary/80` so direction matches `text-inverse` on light and dark primary fills.
				 * The focus line can't be seen on the fill, so it stands outside.
				 */
				default:
					'bg-primary text-primary-foreground hover:bg-(--ob-sys-color-action-primary-hover) focus-visible:outline-offset-2 active:bg-(--ob-sys-color-action-primary-pressed)',
				/*
				 * Orchbee adaptation: the choice beside a primary action is a hairline on whatever it
				 * stands on, under both of upstream's names for it, and lights with the ghost button's
				 * wash. Upstream fills one with the page's color and the other with a gray.
				 */
				outline: HAIRLINE,
				secondary: HAIRLINE,
				/*
				 * Orchbee adaptation: a ghost button lights with the neutral hover surface
				 * (`--ob-sys-color-surface-hovered`), a wash of the ink that shows on the window's
				 * ground and on a sheet alike in both themes, where upstream's `bg-muted` is the
				 * ground's own color and cannot be seen on it.
				 */
				ghost: `${WASH} hover:text-foreground focus-visible:text-foreground aria-expanded:text-foreground`,
				/*
				 * Orchbee adaptation: destructive tint fills match the resolved status-tint steps
				 * (`10%/15%` light, `15%/20%` dark) through the `--destructive` alias instead of
				 * upstream's lower-contrast `20%/30%` dark wash.
				 */
				destructive:
					'bg-destructive/10 text-destructive hover:bg-destructive/15 dark:bg-destructive/15 dark:hover:bg-destructive/20',
				link: 'text-primary underline-offset-4 hover:underline',
			},
			size: {
				default: 'h-8 gap-1.5 px-2.5',
				xs: 'h-6 gap-1 rounded-sm px-2',
				sm: 'h-7 gap-1 px-2.5',
				lg: 'h-9 gap-1.5 px-2.5',
				icon: 'size-8',
				'icon-xs': 'size-6 rounded-sm',
				'icon-sm': 'size-7',
				'icon-lg': 'size-9',
			},
		},
		defaultVariants: {
			variant: 'default',
			size: 'default',
		},
	},
);

function Button({
	className,
	variant = 'default',
	size = 'default',
	...props
}: ButtonPrimitive.Props & VariantProps<typeof buttonVariants>) {
	return (
		<ButtonPrimitive
			data-slot='button'
			className={cn(buttonVariants({ variant, size, className }))}
			{...props}
		/>
	);
}

export { Button };
