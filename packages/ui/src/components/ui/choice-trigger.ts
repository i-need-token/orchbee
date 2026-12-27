import { cva } from 'class-variance-authority';

/*
 * Orchbee adaptation: what opens a list of choices, a select or a combobox, rests as quiet as a
 * field, with its line, corners and heights, where upstream fills it like a button. While its list is
 * open it is the raised place the list comes from.
 */
export const choiceTriggerVariants = cva(
	"flex w-fit items-center justify-between gap-1.5 rounded-md border border-border bg-transparent pr-2 pl-2.5 [font:var(--ob-sys-typography-control-sm)] whitespace-nowrap text-foreground transition-[background-color,border-color,box-shadow] duration-(--ob-sys-motion-duration-fast) ease-(--ob-sys-motion-easing-standard) select-none hover:border-(--ob-sys-color-border-strong) disabled:pointer-events-none disabled:opacity-50 aria-invalid:border-destructive data-popup-open:border-border data-popup-open:bg-popover data-popup-open:shadow-(--ob-sys-shadow-raised) [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
	{
		variants: {
			size: {
				default: 'h-8',
				sm: 'h-7',
				xs: 'h-6 rounded-sm',
			},
		},
		defaultVariants: {
			size: 'default',
		},
	},
);
