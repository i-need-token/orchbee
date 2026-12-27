import { cn } from '#lib';

/*
 * Orchbee adaptation: a key is a hairline chip. Upstream's fill is the window ground's color, a warm
 * spot on a light sheet and a hole in a dark one. In a button, which has an edge of its own, a key is
 * plain and quiet, in the button's ink.
 */
function Kbd({ className, ...props }: React.ComponentProps<'kbd'>) {
	return (
		<kbd
			data-slot='kbd'
			className={cn(
				'pointer-events-none inline-flex h-5 w-fit min-w-5 items-center justify-center gap-1 rounded-(--ob-ref-radius-sm) border border-border px-1 [font:var(--ob-sys-typography-label-sm)] text-muted-foreground select-none in-[button]:border-transparent in-[button]:[font:var(--ob-sys-typography-label-xs)] in-[button]:text-current in-[button]:opacity-(--ob-sys-opacity-muted) in-data-[slot=tooltip-content]:border-(--ob-sys-color-text-inverse)/25 in-data-[slot=tooltip-content]:text-current [&_svg:not([class*="size-"])]:size-3',
				className,
			)}
			{...props}
		/>
	);
}

export { Kbd };
