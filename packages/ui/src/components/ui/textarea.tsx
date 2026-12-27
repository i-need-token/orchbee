import * as React from 'react';
import { cva, type VariantProps } from 'class-variance-authority';

import { cn } from '#lib';

import { TEXT_FIELD } from './text-field';

/*
 * Orchbee adaptation: the field for a text of several lines starts as high as one of a single line,
 * its first line where that one has it, and grows with its text; it has no handle to drag.
 */
const textareaVariants = cva(`block field-sizing-content resize-none ${TEXT_FIELD}`, {
	variants: {
		size: {
			default: 'min-h-8 rounded-md px-2.5 py-1.5',
			sm: 'min-h-7 rounded-md px-2 py-1',
		},
	},
	defaultVariants: {
		size: 'default',
	},
});

function Textarea({
	className,
	size,
	...props
}: React.ComponentProps<'textarea'> & VariantProps<typeof textareaVariants>) {
	return (
		<textarea
			data-slot='textarea'
			className={cn(textareaVariants({ size }), className)}
			{...props}
		/>
	);
}

export { Textarea };
