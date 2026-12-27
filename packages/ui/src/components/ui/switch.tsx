import { Switch as SwitchPrimitive } from '@base-ui/react/switch';

import { cn } from '#lib';

/*
 * Orchbee adaptation: while it is off, a switch is a groove of the window's ground with an edge that
 * can be seen; on, it takes the action's color. Its knob is a small sheet with the product's edge, on
 * whole pixels, one pixel inside the track's edge at either end; in the dark, where a sheet hardly
 * stands out from the groove, the off knob takes a quiet icon's ink. The focus line keeps outside, as
 * a checkbox's does.
 */
function Switch({
	className,
	size = 'default',
	...props
}: SwitchPrimitive.Root.Props & {
	size?: 'sm' | 'default';
}) {
	return (
		<SwitchPrimitive.Root
			data-slot='switch'
			data-size={size}
			className={cn(
				'peer group/switch relative inline-flex shrink-0 items-center rounded-full border border-(--ob-sys-color-border-strong) bg-(--ob-sys-color-surface-subtle) p-px transition-[background-color,border-color] duration-(--ob-sys-motion-duration-fast) ease-(--ob-sys-motion-easing-standard) after:absolute after:-inset-x-3 after:-inset-y-2 focus-visible:outline-offset-2 aria-invalid:border-destructive data-checked:border-primary data-checked:bg-primary data-disabled:pointer-events-none data-disabled:opacity-50 data-[size=default]:h-4.5 data-[size=default]:w-8 data-[size=sm]:h-3.5 data-[size=sm]:w-6',
				className,
			)}
			{...props}
		>
			<SwitchPrimitive.Thumb
				data-slot='switch-thumb'
				className='pointer-events-none block rounded-full bg-popover shadow-(--ob-sys-shadow-current) transition-transform duration-(--ob-sys-motion-duration-fast) ease-(--ob-sys-motion-easing-standard) group-data-[size=default]/switch:size-3.5 group-data-[size=sm]/switch:size-2.5 data-checked:translate-x-full data-checked:bg-primary-foreground dark:data-unchecked:bg-(--ob-sys-color-icon-muted)'
			/>
		</SwitchPrimitive.Root>
	);
}

export { Switch };
