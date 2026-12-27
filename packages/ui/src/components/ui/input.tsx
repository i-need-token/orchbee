import * as React from 'react';
import { Input as InputPrimitive } from '@base-ui/react/input';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '#lib';

import { TEXT_FIELD } from './text-field';

const inputVariants = cva(TEXT_FIELD, {
	variants: {
		size: {
			default: 'h-8 rounded-md px-2.5',
			sm: 'h-7 rounded-md px-2',
			xs: 'h-6 rounded-sm px-2',
		},
	},
	defaultVariants: {
		size: 'default',
	},
});

/* Orchbee adaptation: `size` is the height among the product's controls, not the HTML attribute. */
function Input({
	className,
	size,
	...props
}: Omit<React.ComponentProps<'input'>, 'size'> & VariantProps<typeof inputVariants>) {
	return (
		<InputPrimitive
			data-slot='input'
			className={cn(inputVariants({ size }), className)}
			{...props}
		/>
	);
}

export { Input };
