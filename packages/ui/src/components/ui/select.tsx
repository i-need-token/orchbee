import * as React from 'react';
import { Select as SelectPrimitive } from '@base-ui/react/select';

import { cn } from '#lib';

import { usePopupContainer } from '../../popup-container-provider';
import { usePopupCollisionPadding } from '../../popup-top-inset-provider';
import { ProductIcon } from '../../product-icon';
import { choiceTriggerVariants } from './choice-trigger';

const Select = SelectPrimitive.Root;

function SelectValue({ className, ...props }: SelectPrimitive.Value.Props) {
	return (
		<SelectPrimitive.Value
			data-slot='select-value'
			className={cn('flex flex-1 text-left', className)}
			{...props}
		/>
	);
}

function SelectTrigger({
	className,
	size = 'default',
	children,
	...props
}: SelectPrimitive.Trigger.Props & {
	size?: 'xs' | 'sm' | 'default';
}) {
	return (
		<SelectPrimitive.Trigger
			data-slot='select-trigger'
			data-size={size}
			className={cn(
				choiceTriggerVariants({ size }),
				'data-placeholder:text-muted-foreground *:data-[slot=select-value]:line-clamp-1 *:data-[slot=select-value]:flex *:data-[slot=select-value]:items-center *:data-[slot=select-value]:gap-1.5',
				className,
			)}
			{...props}
		>
			{children}
			<SelectPrimitive.Icon className='text-muted-foreground'>
				<ProductIcon name='chevron-down' />
			</SelectPrimitive.Icon>
		</SelectPrimitive.Trigger>
	);
}

/*
 * Orchbee adaptation: the list opens below its trigger, end-aligned, as a rounded card with inset
 * rounded entries, instead of laying the chosen entry over the trigger. It sits on the modal layer,
 * because a choice opened from a dialog must paint above it.
 */
function SelectContent({
	className,
	children,
	side = 'bottom',
	sideOffset = 4,
	align = 'end',
	alignOffset = 0,
	alignItemWithTrigger = false,
	...props
}: SelectPrimitive.Popup.Props &
	Pick<
		SelectPrimitive.Positioner.Props,
		'align' | 'alignOffset' | 'side' | 'sideOffset' | 'alignItemWithTrigger'
	>) {
	const collisionPadding = usePopupCollisionPadding();
	const container = usePopupContainer();
	return (
		<SelectPrimitive.Portal container={container}>
			<SelectPrimitive.Positioner
				collisionPadding={collisionPadding}
				side={side}
				sideOffset={sideOffset}
				align={align}
				alignOffset={alignOffset}
				alignItemWithTrigger={alignItemWithTrigger}
				className='isolate z-(--ob-ref-layer-modal)'
			>
				<SelectPrimitive.Popup
					data-slot='select-content'
					data-align-trigger={alignItemWithTrigger}
					className={cn(
						'relative isolate max-h-(--available-height) w-max max-w-(--available-width) min-w-(--anchor-width) origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-(--ob-sys-shadow-overlay) ring-1 ring-border duration-100 data-[align-trigger=true]:animate-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
						className,
					)}
					{...props}
				>
					<SelectScrollUpButton />
					<SelectPrimitive.List>{children}</SelectPrimitive.List>
					<SelectScrollDownButton />
				</SelectPrimitive.Popup>
			</SelectPrimitive.Positioner>
		</SelectPrimitive.Portal>
	);
}

function SelectItem({ className, children, ...props }: SelectPrimitive.Item.Props) {
	return (
		<SelectPrimitive.Item
			data-slot='select-item'
			className={cn(
				'relative flex min-h-7 w-full cursor-default items-center gap-1.5 rounded-sm py-1 pr-8 pl-1.5 [font:var(--ob-sys-typography-control-sm)] outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*="size-"])]:size-3.5 *:[span]:last:flex *:[span]:last:items-center *:[span]:last:gap-2',
				className,
			)}
			{...props}
		>
			<SelectPrimitive.ItemText className='flex flex-1 shrink-0 gap-2 whitespace-nowrap'>
				{children}
			</SelectPrimitive.ItemText>
			<SelectPrimitive.ItemIndicator
				render={
					<span className='pointer-events-none absolute right-2 flex size-4 items-center justify-center' />
				}
			>
				<ProductIcon name='check' />
			</SelectPrimitive.ItemIndicator>
		</SelectPrimitive.Item>
	);
}

function SelectScrollUpButton({
	className,
	...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollUpArrow>) {
	return (
		<SelectPrimitive.ScrollUpArrow
			data-slot='select-scroll-up-button'
			className={cn(
				'top-0 z-10 flex w-full cursor-default items-center justify-center bg-popover py-1 text-muted-foreground *:rotate-180',
				className,
			)}
			{...props}
		>
			<ProductIcon name='chevron-down' />
		</SelectPrimitive.ScrollUpArrow>
	);
}

function SelectScrollDownButton({
	className,
	...props
}: React.ComponentProps<typeof SelectPrimitive.ScrollDownArrow>) {
	return (
		<SelectPrimitive.ScrollDownArrow
			data-slot='select-scroll-down-button'
			className={cn(
				'bottom-0 z-10 flex w-full cursor-default items-center justify-center bg-popover py-1 text-muted-foreground',
				className,
			)}
			{...props}
		>
			<ProductIcon name='chevron-down' />
		</SelectPrimitive.ScrollDownArrow>
	);
}

export { Select, SelectContent, SelectItem, SelectTrigger, SelectValue };
