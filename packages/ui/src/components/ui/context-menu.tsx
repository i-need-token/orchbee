'use client';

import * as React from 'react';
import { ContextMenu as ContextMenuPrimitive } from '@base-ui/react/context-menu';

import { cn } from '#lib';

import { MenuCloseContext } from '../../menu-close';
import { usePopupActions } from '../../open-popups-provider';
import { usePopupContainer } from '../../popup-container-provider';
import { usePopupCollisionPadding } from '../../popup-top-inset-provider';
import { ProductIcon } from '../../product-icon';

/*
 * Orchbee adaptation: macOS opens the menu as the button goes down, and a hand that slips a few
 * pixels before it lets go does so over a row, which the primitive takes for a choice however short
 * the press was. A release this soon after the opening still belongs to the click that opened the
 * menu and chooses nothing. A longer press, let go over a row, chooses it as in any menu there.
 */
const OPENING_CLICK_MS = 300;
const OpenedAtContext = React.createContext<React.RefObject<number>>({ current: -Infinity });

type RowMouseUp = NonNullable<ContextMenuPrimitive.Item.Props['onMouseUp']>;

function useOpeningClickGuard(onMouseUp: RowMouseUp | undefined): RowMouseUp {
	const openedAt = React.useContext(OpenedAtContext);
	return (event) => {
		if (event.timeStamp - openedAt.current < OPENING_CLICK_MS) event.preventBaseUIHandler();
		onMouseUp?.(event);
	};
}

function ContextMenu({ actionsRef, onOpenChange, ...props }: ContextMenuPrimitive.Root.Props) {
	// Orchbee adaptation: a row inside reaches `close` through `useMenuClose`.
	const { actions, close } = usePopupActions(actionsRef);
	const openedAt = React.useRef(-Infinity);
	return (
		<MenuCloseContext value={close}>
			<OpenedAtContext value={openedAt}>
				<ContextMenuPrimitive.Root
					data-slot='context-menu'
					actionsRef={actions}
					onOpenChange={(open, details) => {
						if (open) openedAt.current = details.event.timeStamp;
						onOpenChange?.(open, details);
					}}
					{...props}
				/>
			</OpenedAtContext>
		</MenuCloseContext>
	);
}

function ContextMenuTrigger({ className, ...props }: ContextMenuPrimitive.Trigger.Props) {
	return (
		<ContextMenuPrimitive.Trigger
			data-slot='context-menu-trigger'
			className={cn('select-none', className)}
			{...props}
		/>
	);
}

function ContextMenuContent({
	className,
	align = 'start',
	alignOffset = 4,
	side = 'right',
	sideOffset = 0,
	...props
}: ContextMenuPrimitive.Popup.Props &
	Pick<ContextMenuPrimitive.Positioner.Props, 'align' | 'alignOffset' | 'side' | 'sideOffset'>) {
	const collisionPadding = usePopupCollisionPadding();
	const container = usePopupContainer();
	return (
		<ContextMenuPrimitive.Portal container={container}>
			<ContextMenuPrimitive.Positioner
				className='isolate z-(--ob-ref-layer-modal) outline-none'
				align={align}
				alignOffset={alignOffset}
				collisionPadding={collisionPadding}
				side={side}
				sideOffset={sideOffset}
			>
				<ContextMenuPrimitive.Popup
					data-slot='context-menu-content'
					className={cn(
						'z-50 max-h-(--available-height) w-(--ob-ref-size-menu) max-w-(--available-width) origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-(--ob-sys-shadow-overlay) ring-1 ring-border duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
						className,
					)}
					{...props}
				/>
			</ContextMenuPrimitive.Positioner>
		</ContextMenuPrimitive.Portal>
	);
}

function ContextMenuGroup({ ...props }: ContextMenuPrimitive.Group.Props) {
	return <ContextMenuPrimitive.Group data-slot='context-menu-group' {...props} />;
}

function ContextMenuLabel({
	className,
	inset,
	...props
}: ContextMenuPrimitive.GroupLabel.Props & {
	inset?: boolean;
}) {
	return (
		<ContextMenuPrimitive.GroupLabel
			data-slot='context-menu-label'
			data-inset={inset}
			className={cn(
				'px-1.5 py-1 [font:var(--ob-sys-typography-label-sm)] text-muted-foreground data-inset:pl-7',
				className,
			)}
			{...props}
		/>
	);
}

function ContextMenuItem({
	className,
	inset,
	variant = 'default',
	...props
}: ContextMenuPrimitive.Item.Props & {
	inset?: boolean;
	variant?: 'default' | 'destructive';
}) {
	return (
		<ContextMenuPrimitive.Item
			data-slot='context-menu-item'
			data-inset={inset}
			data-variant={variant}
			/*
			 * Orchbee adaptation: destructive focus fill uses `15%` in dark mode to match gated
			 * status-tint floors, and destructive icons use full `text-destructive` instead of `/70`
			 * so both label and icon meet 4.5:1.
			 */
			className={cn(
				"group/context-menu-item relative flex min-h-7 cursor-default items-center gap-1.5 rounded-sm px-1.5 py-1 [font:var(--ob-sys-typography-control-sm)] outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/15 data-disabled:pointer-events-none data-disabled:opacity-50 [&_[data-icon]]:text-muted-foreground focus:[&_[data-icon]]:text-accent-foreground data-[variant=destructive]:[&_[data-icon]]:text-destructive data-[variant=destructive]:focus:[&_[data-icon]]:text-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5 focus:*:[svg]:text-accent-foreground data-[variant=destructive]:*:[svg]:text-destructive",
				className,
			)}
			{...props}
			onMouseUp={useOpeningClickGuard(props.onMouseUp)}
		/>
	);
}

function ContextMenuSub({ ...props }: ContextMenuPrimitive.SubmenuRoot.Props) {
	return <ContextMenuPrimitive.SubmenuRoot data-slot='context-menu-sub' {...props} />;
}

function ContextMenuSubTrigger({
	className,
	inset,
	disclosure = true,
	children,
	...props
}: ContextMenuPrimitive.SubmenuTrigger.Props & {
	inset?: boolean;
	/**
	 * Orchbee adaptation: `false` drops the trailing arrow, for a row whose own command runs on a
	 * press and whose submenu opens from a mark the row shows itself.
	 */
	disclosure?: boolean;
}) {
	return (
		<ContextMenuPrimitive.SubmenuTrigger
			data-slot='context-menu-sub-trigger'
			data-inset={inset}
			className={cn(
				"flex min-h-7 cursor-default items-center gap-1.5 rounded-sm px-1.5 py-1 [font:var(--ob-sys-typography-control-sm)] outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-popup-open:bg-accent data-popup-open:text-accent-foreground data-open:bg-accent data-open:text-accent-foreground [&_[data-icon]]:text-muted-foreground focus:[&_[data-icon]]:text-accent-foreground data-popup-open:[&_[data-icon]]:text-accent-foreground data-open:[&_[data-icon]]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
				className,
			)}
			{...props}
		>
			{children}
			{disclosure ? (
				<span className='ml-auto'>
					<ProductIcon name='chevron-right' />
				</span>
			) : null}
		</ContextMenuPrimitive.SubmenuTrigger>
	);
}

function ContextMenuSubContent({
	className,
	...props
}: React.ComponentProps<typeof ContextMenuContent>) {
	return (
		<ContextMenuContent
			data-slot='context-menu-sub-content'
			className={cn('shadow-(--ob-sys-shadow-overlay)', className)}
			side='right'
			{...props}
		/>
	);
}

function ContextMenuCheckboxItem({
	className,
	children,
	checked,
	inset,
	...props
}: ContextMenuPrimitive.CheckboxItem.Props & {
	inset?: boolean;
}) {
	return (
		<ContextMenuPrimitive.CheckboxItem
			data-slot='context-menu-checkbox-item'
			data-inset={inset}
			className={cn(
				"relative flex min-h-7 cursor-default items-center gap-1.5 rounded-sm py-1 pr-8 pl-1.5 [font:var(--ob-sys-typography-control-sm)] outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_[data-icon]]:text-muted-foreground focus:[&_[data-icon]]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
				className,
			)}
			checked={checked}
			{...props}
			onMouseUp={useOpeningClickGuard(props.onMouseUp)}
		>
			<span className='pointer-events-none absolute right-2 flex [&_[data-icon]]:text-foreground!'>
				<ContextMenuPrimitive.CheckboxItemIndicator>
					<ProductIcon name='check' />
				</ContextMenuPrimitive.CheckboxItemIndicator>
			</span>
			{children}
		</ContextMenuPrimitive.CheckboxItem>
	);
}

function ContextMenuRadioGroup({ ...props }: ContextMenuPrimitive.RadioGroup.Props) {
	return <ContextMenuPrimitive.RadioGroup data-slot='context-menu-radio-group' {...props} />;
}

function ContextMenuRadioItem({
	className,
	children,
	inset,
	...props
}: ContextMenuPrimitive.RadioItem.Props & {
	inset?: boolean;
}) {
	return (
		<ContextMenuPrimitive.RadioItem
			data-slot='context-menu-radio-item'
			data-inset={inset}
			className={cn(
				"relative flex min-h-7 cursor-default items-center gap-1.5 rounded-sm py-1 pr-8 pl-1.5 [font:var(--ob-sys-typography-control-sm)] outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_[data-icon]]:text-muted-foreground focus:[&_[data-icon]]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
				className,
			)}
			{...props}
			onMouseUp={useOpeningClickGuard(props.onMouseUp)}
		>
			<span className='pointer-events-none absolute right-2 flex [&_[data-icon]]:text-foreground!'>
				<ContextMenuPrimitive.RadioItemIndicator>
					<ProductIcon name='check' />
				</ContextMenuPrimitive.RadioItemIndicator>
			</span>
			{children}
		</ContextMenuPrimitive.RadioItem>
	);
}

function ContextMenuSeparator({ className, ...props }: ContextMenuPrimitive.Separator.Props) {
	return (
		<ContextMenuPrimitive.Separator
			data-slot='context-menu-separator'
			className={cn('-mx-1 my-1 h-px bg-border', className)}
			{...props}
		/>
	);
}

function ContextMenuShortcut({ className, ...props }: React.ComponentProps<'span'>) {
	return (
		<span
			data-slot='context-menu-shortcut'
			className={cn(
				'ml-auto shrink-9999 text-end [font:var(--ob-sys-typography-label-sm)] text-muted-foreground group-focus/context-menu-item:text-accent-foreground',
				className,
			)}
			{...props}
		/>
	);
}

export {
	ContextMenu,
	ContextMenuTrigger,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuCheckboxItem,
	ContextMenuRadioItem,
	ContextMenuLabel,
	ContextMenuSeparator,
	ContextMenuShortcut,
	ContextMenuGroup,
	ContextMenuSub,
	ContextMenuSubContent,
	ContextMenuSubTrigger,
	ContextMenuRadioGroup,
};
