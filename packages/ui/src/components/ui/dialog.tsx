import * as React from 'react';
import { Dialog as DialogPrimitive } from '@base-ui/react/dialog';

import { cn } from '#lib';
import { Button } from '#components/ui/button';

import { usePopupContainer } from '../../popup-container-provider';
import { ProductIcon } from '../../product-icon';

function Dialog({ ...props }: DialogPrimitive.Root.Props) {
	return <DialogPrimitive.Root data-slot='dialog' {...props} />;
}

/* Orchbee adaptation: the dialog opens in the container `PopupContainerProvider` names. */
function DialogPortal({ ...props }: DialogPrimitive.Portal.Props) {
	const container = usePopupContainer();
	return <DialogPrimitive.Portal container={container} data-slot='dialog-portal' {...props} />;
}

/* Orchbee adaptation: a press on the scrim leaves the keyboard where it was in the dialog. */
function DialogOverlay({ className, ...props }: DialogPrimitive.Backdrop.Props) {
	return (
		<DialogPrimitive.Backdrop
			data-slot='dialog-overlay'
			onMouseDown={(event) => event.preventDefault()}
			className={cn(
				'fixed inset-0 isolate z-(--ob-ref-layer-modal) bg-(--ob-sys-color-surface-scrim-subtle) duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0',
				className,
			)}
			{...props}
		/>
	);
}

function DialogContent({
	className,
	closeLabel = 'Close',
	children,
	showCloseButton = true,
	...props
}: DialogPrimitive.Popup.Props & {
	closeLabel?: string;
	showCloseButton?: boolean;
}) {
	return (
		<DialogPortal>
			<DialogOverlay />
			<DialogPrimitive.Popup
				data-slot='dialog-content'
				className={cn(
					'fixed top-1/2 left-1/2 z-(--ob-ref-layer-modal) grid w-full max-w-[calc(100%-2rem)] -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 [font:var(--ob-sys-typography-body-sm)] text-popover-foreground shadow-(--ob-sys-shadow-dialog) duration-100 outline-none sm:max-w-(--ob-ref-size-dialog) data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
					className,
				)}
				{...props}
			>
				{children}
				{showCloseButton && (
					<DialogPrimitive.Close
						data-slot='dialog-close'
						render={<Button variant='ghost' className='absolute top-2 right-2' size='icon-sm' />}
					>
						<ProductIcon name='close' />
						<span className='sr-only'>{closeLabel}</span>
					</DialogPrimitive.Close>
				)}
			</DialogPrimitive.Popup>
		</DialogPortal>
	);
}

function DialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
	return (
		<div data-slot='dialog-header' className={cn('flex flex-col gap-2', className)} {...props} />
	);
}

function DialogFooter({
	className,
	showCloseButton = false,
	children,
	...props
}: React.ComponentProps<'div'> & {
	showCloseButton?: boolean;
}) {
	return (
		<div
			data-slot='dialog-footer'
			className={cn('flex flex-col-reverse gap-2 sm:flex-row sm:justify-end', className)}
			{...props}
		>
			{children}
			{showCloseButton && (
				<DialogPrimitive.Close render={<Button variant='outline' />}>Close</DialogPrimitive.Close>
			)}
		</div>
	);
}

function DialogTitle({ className, ...props }: DialogPrimitive.Title.Props) {
	return (
		<DialogPrimitive.Title
			data-slot='dialog-title'
			className={cn('[font:var(--ob-sys-typography-heading-xs)]', className)}
			{...props}
		/>
	);
}

function DialogDescription({ className, ...props }: DialogPrimitive.Description.Props) {
	return (
		<DialogPrimitive.Description
			data-slot='dialog-description'
			className={cn(
				'[font:var(--ob-sys-typography-body-sm)] text-muted-foreground *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground',
				className,
			)}
			{...props}
		/>
	);
}

export { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle };
