import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '#lib';
import { Button } from '#components/ui/button';
import { Input } from '#components/ui/input';

/*
 * Orchbee adaptation: the group is the field, with `Input`'s line, corners and heights. It shows the
 * states of the input in it and of nothing else, so a button that can't be used leaves it as it is.
 */
const inputGroupVariants = cva(
	'group/input-group relative flex w-full min-w-0 items-center border border-border transition-[border-color] duration-(--ob-sys-motion-duration-fast) ease-(--ob-sys-motion-easing-standard) hover:border-(--ob-sys-color-border-strong) has-[[data-slot=input-group-control]:disabled]:opacity-50 has-[[data-slot=input-group-control]:focus-visible]:border-ring has-[[data-slot=input-group-control][aria-invalid=true]]:border-destructive has-[>[data-align=inline-end]]:[&>input]:pr-1.5 has-[>[data-align=inline-start]]:[&>input]:pl-1.5',
	{
		variants: {
			size: {
				default: 'h-8 rounded-md',
				sm: 'h-7 rounded-md',
				xs: 'h-6 rounded-sm',
			},
		},
		defaultVariants: {
			size: 'default',
		},
	},
);

function InputGroup({
	className,
	size = 'default',
	...props
}: React.ComponentProps<'div'> & VariantProps<typeof inputGroupVariants>) {
	return (
		<div
			data-slot='input-group'
			data-size={size}
			role='group'
			className={cn(inputGroupVariants({ size }), className)}
			{...props}
		/>
	);
}

/*
 * Orchbee adaptation: a button at either end stands as far from the end as from the line above and
 * below it, 4px in the default height and 2px in the smaller ones.
 */
const inputGroupAddonVariants = cva(
	"flex cursor-text items-center justify-center gap-2 [font:var(--ob-sys-typography-control-sm)] text-muted-foreground select-none group-data-[disabled=true]/input-group:opacity-50 group-data-[size=xs]/input-group:gap-0.5 [&>svg:not([class*='size-'])]:size-3.5",
	{
		variants: {
			align: {
				'inline-start':
					'order-first pl-2 group-data-[size=xs]/input-group:pl-1.5 has-[>button:first-child]:pl-px group-data-[size=default]/input-group:has-[>button:first-child]:pl-0.75',
				'inline-end':
					'order-last pr-2 group-data-[size=xs]/input-group:pr-1.5 has-[>button:last-child]:pr-px group-data-[size=default]/input-group:has-[>button:last-child]:pr-0.75',
			},
		},
		defaultVariants: {
			align: 'inline-start',
		},
	},
);

function InputGroupAddon({
	className,
	align = 'inline-start',
	...props
}: React.ComponentProps<'div'> & VariantProps<typeof inputGroupAddonVariants>) {
	return (
		<div
			role='group'
			data-slot='input-group-addon'
			data-align={align}
			className={cn(inputGroupAddonVariants({ align }), className)}
			onClick={(e) => {
				// Orchbee adaptation: a press in a menu that a button here opened bubbles to this addon, but
				// is not on it.
				const target = e.target as HTMLElement;
				if (!e.currentTarget.contains(target) || target.closest('button')) {
					return;
				}
				e.currentTarget.parentElement?.querySelector('input')?.focus();
			}}
			{...props}
		/>
	);
}

/* Orchbee adaptation: a button's corner is the field's less the room between them. */
const inputGroupButtonVariants = cva(
	'rounded-(--ob-ref-radius-sm) group-data-[size=sm]/input-group:rounded-sm',
	{
		variants: {
			size: {
				xs: 'px-1.5 group-data-[size=xs]/input-group:h-5',
				'icon-xs': 'group-data-[size=xs]/input-group:size-5',
			},
		},
		defaultVariants: {
			size: 'xs',
		},
	},
);

function InputGroupButton({
	className,
	type = 'button',
	variant = 'ghost',
	size = 'xs',
	...props
}: Omit<React.ComponentProps<typeof Button>, 'size' | 'type'> & {
	size?: 'xs' | 'icon-xs';
	type?: 'button' | 'submit' | 'reset';
}) {
	return (
		<Button
			type={type}
			size={size}
			variant={variant}
			className={cn(inputGroupButtonVariants({ size }), className)}
			{...props}
		/>
	);
}

function InputGroupInput({ className, ...props }: React.ComponentProps<typeof Input>) {
	return (
		<Input
			data-slot='input-group-control'
			className={cn('h-full flex-1 rounded-none border-0 disabled:opacity-100', className)}
			{...props}
		/>
	);
}

export { InputGroup, InputGroupAddon, InputGroupButton, InputGroupInput };
