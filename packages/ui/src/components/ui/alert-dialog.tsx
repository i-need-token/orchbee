'use client';

import * as React from 'react';
import { AlertDialog as AlertDialogPrimitive } from '@base-ui/react/alert-dialog';

import { cn } from '#lib';
import { Button } from '#components/ui/button';

import { usePopupContainer } from '../../popup-container-provider';

function AlertDialog({ ...props }: AlertDialogPrimitive.Root.Props) {
	return <AlertDialogPrimitive.Root data-slot='alert-dialog' {...props} />;
}

/* Orchbee adaptation: the dialog opens in the container `PopupContainerProvider` names. */
function AlertDialogPortal({ ...props }: AlertDialogPrimitive.Portal.Props) {
	const container = usePopupContainer();
	return (
		<AlertDialogPrimitive.Portal container={container} data-slot='alert-dialog-portal' {...props} />
	);
}

/* Orchbee adaptation: a press on the scrim leaves the keyboard where it was in the dialog. */
function AlertDialogOverlay({ className, ...props }: AlertDialogPrimitive.Backdrop.Props) {
	return (
		<AlertDialogPrimitive.Backdrop
			data-slot='alert-dialog-overlay'
			onMouseDown={(event) => event.preventDefault()}
			className={cn(
				'fixed inset-0 isolate z-(--ob-ref-layer-modal) bg-(--ob-sys-color-surface-scrim-subtle) duration-100 data-open:animate-in data-open:fade-in-0 data-closed:animate-out data-closed:fade-out-0',
				className,
			)}
			{...props}
		/>
	);
}

/* Orchbee adaptation: Enter on a checkbox gives the answer whose button opened with the focus, as
   Enter on that button does; the key turns no checkbox over. */
function AlertDialogContent({
	className,
	initialFocus,
	onKeyDown,
	size = 'default',
	...props
}: AlertDialogPrimitive.Popup.Props & {
	size?: 'default' | 'sm';
}) {
	const answerFromCheckbox: NonNullable<typeof onKeyDown> = (event) => {
		onKeyDown?.(event);
		if (event.key !== 'Enter' || event.defaultPrevented) return;
		if (!(event.target instanceof Element)) return;
		if (event.target.getAttribute('role') !== 'checkbox') return;
		if (typeof initialFocus !== 'object') return;
		event.preventDefault();
		initialFocus.current?.click();
	};
	return (
		<AlertDialogPortal>
			<AlertDialogOverlay />
			<AlertDialogPrimitive.Popup
				data-slot='alert-dialog-content'
				data-size={size}
				initialFocus={initialFocus}
				onKeyDown={answerFromCheckbox}
				className={cn(
					'group/alert-dialog-content fixed top-1/2 left-1/2 z-(--ob-ref-layer-modal) grid w-full -translate-x-1/2 -translate-y-1/2 gap-4 rounded-xl bg-popover p-4 text-popover-foreground shadow-(--ob-sys-shadow-dialog) duration-100 outline-none data-[size=default]:max-w-xs data-[size=sm]:max-w-xs data-[size=default]:sm:max-w-(--ob-ref-size-dialog) data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
					className,
				)}
				{...props}
			/>
		</AlertDialogPortal>
	);
}

function AlertDialogHeader({ className, ...props }: React.ComponentProps<'div'>) {
	return (
		<div
			data-slot='alert-dialog-header'
			className={cn(
				'grid grid-rows-[auto_1fr] place-items-center gap-1.5 text-center has-data-[slot=alert-dialog-media]:grid-rows-[auto_auto_1fr] has-data-[slot=alert-dialog-media]:gap-x-4 sm:group-data-[size=default]/alert-dialog-content:place-items-start sm:group-data-[size=default]/alert-dialog-content:text-left sm:group-data-[size=default]/alert-dialog-content:has-data-[slot=alert-dialog-media]:grid-rows-[auto_1fr]',
				className,
			)}
			{...props}
		/>
	);
}

function AlertDialogFooter({ className, ...props }: React.ComponentProps<'div'>) {
	return (
		<div
			data-slot='alert-dialog-footer'
			className={cn(
				'flex flex-col-reverse gap-2 group-data-[size=sm]/alert-dialog-content:grid group-data-[size=sm]/alert-dialog-content:grid-cols-2 sm:flex-row sm:justify-end',
				className,
			)}
			{...props}
		/>
	);
}

function AlertDialogTitle({
	className,
	...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Title>) {
	return (
		<AlertDialogPrimitive.Title
			data-slot='alert-dialog-title'
			className={cn(
				'[font:var(--ob-sys-typography-heading-xs)] sm:group-data-[size=default]/alert-dialog-content:group-has-data-[slot=alert-dialog-media]/alert-dialog-content:col-start-2',
				className,
			)}
			{...props}
		/>
	);
}

function AlertDialogDescription({
	className,
	...props
}: React.ComponentProps<typeof AlertDialogPrimitive.Description>) {
	return (
		<AlertDialogPrimitive.Description
			data-slot='alert-dialog-description'
			className={cn(
				'[font:var(--ob-sys-typography-body-sm)] text-balance text-muted-foreground md:text-pretty *:[a]:underline *:[a]:underline-offset-3 *:[a]:hover:text-foreground',
				className,
			)}
			{...props}
		/>
	);
}

function AlertDialogAction({ className, ...props }: React.ComponentProps<typeof Button>) {
	return <Button data-slot='alert-dialog-action' className={cn(className)} {...props} />;
}

function AlertDialogCancel({
	className,
	variant = 'outline',
	size = 'default',
	...props
}: AlertDialogPrimitive.Close.Props &
	Pick<React.ComponentProps<typeof Button>, 'variant' | 'size'>) {
	return (
		<AlertDialogPrimitive.Close
			data-slot='alert-dialog-cancel'
			className={cn(className)}
			render={<Button variant={variant} size={size} />}
			{...props}
		/>
	);
}

export {
	AlertDialog,
	AlertDialogAction,
	AlertDialogCancel,
	AlertDialogContent,
	AlertDialogDescription,
	AlertDialogFooter,
	AlertDialogHeader,
	AlertDialogTitle,
};
