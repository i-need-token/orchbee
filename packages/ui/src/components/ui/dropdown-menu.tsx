import * as React from 'react';
import { Menu as MenuPrimitive } from '@base-ui/react/menu';

import { cn } from '#lib';

import { MenuCloseContext } from '../../menu-close';
import { OpenPopup, PopupCloseContext, usePopupActions } from '../../open-popups-provider';
import { usePopupContainer } from '../../popup-container-provider';
import { usePopupCollisionPadding } from '../../popup-top-inset-provider';
import { ProductIcon } from '../../product-icon';

function DropdownMenu({ actionsRef, ...props }: MenuPrimitive.Root.Props) {
	// Orchbee adaptation: a row inside reaches `close` through `useMenuClose`, and what closes every
	// popup open from a part of the page through `OpenPopups`.
	const { actions, close } = usePopupActions(actionsRef);
	return (
		<MenuCloseContext value={close}>
			<PopupCloseContext value={close}>
				<MenuPrimitive.Root data-slot='dropdown-menu' actionsRef={actions} {...props} />
			</PopupCloseContext>
		</MenuCloseContext>
	);
}

function DropdownMenuTrigger({ ...props }: MenuPrimitive.Trigger.Props) {
	return <MenuPrimitive.Trigger data-slot='dropdown-menu-trigger' {...props} />;
}

/*
 * Orchbee adaptation: `anchor` places a menu that opens without a trigger, as one a list opens at the
 * pointer for the item under it.
 */
function DropdownMenuContent({
	align = 'start',
	alignOffset = 0,
	anchor,
	side = 'bottom',
	sideOffset = 4,
	className,
	...props
}: MenuPrimitive.Popup.Props &
	Pick<
		MenuPrimitive.Positioner.Props,
		'align' | 'alignOffset' | 'anchor' | 'side' | 'sideOffset'
	>) {
	const collisionPadding = usePopupCollisionPadding();
	const container = usePopupContainer();
	return (
		<MenuPrimitive.Portal container={container}>
			<OpenPopup />
			<MenuPrimitive.Positioner
				className='isolate z-(--ob-ref-layer-modal) outline-none'
				align={align}
				alignOffset={alignOffset}
				anchor={anchor}
				collisionPadding={collisionPadding}
				side={side}
				sideOffset={sideOffset}
			>
				<MenuPrimitive.Popup
					data-slot='dropdown-menu-content'
					className={cn(
						'z-50 max-h-(--available-height) w-(--ob-ref-size-menu) max-w-(--available-width) origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover p-1 text-popover-foreground shadow-(--ob-sys-shadow-overlay) ring-1 ring-border duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:overflow-hidden data-closed:fade-out-0 data-closed:zoom-out-95',
						className,
					)}
					{...props}
				/>
			</MenuPrimitive.Positioner>
		</MenuPrimitive.Portal>
	);
}

function DropdownMenuGroup({ ...props }: MenuPrimitive.Group.Props) {
	return <MenuPrimitive.Group data-slot='dropdown-menu-group' {...props} />;
}

function DropdownMenuLabel({
	className,
	inset,
	...props
}: MenuPrimitive.GroupLabel.Props & {
	inset?: boolean;
}) {
	return (
		<MenuPrimitive.GroupLabel
			data-slot='dropdown-menu-label'
			data-inset={inset}
			className={cn(
				'px-1.5 py-1 [font:var(--ob-sys-typography-label-sm)] text-muted-foreground data-inset:pl-7',
				className,
			)}
			{...props}
		/>
	);
}

function DropdownMenuItem({
	className,
	inset,
	variant = 'default',
	...props
}: MenuPrimitive.Item.Props & {
	inset?: boolean;
	variant?: 'default' | 'destructive';
}) {
	return (
		<MenuPrimitive.Item
			data-slot='dropdown-menu-item'
			data-inset={inset}
			data-variant={variant}
			/*
			 * Orchbee adaptation: destructive focus fill uses `15%` in dark mode to match gated
			 * status-tint floors, and destructive icons use full `text-destructive` instead of `/70`
			 * so both label and icon meet 4.5:1.
			 */
			className={cn(
				"group/dropdown-menu-item relative flex min-h-7 cursor-default items-center gap-1.5 rounded-sm px-1.5 py-1 [font:var(--ob-sys-typography-control-sm)] outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-[variant=destructive]:text-destructive data-[variant=destructive]:focus:bg-destructive/10 data-[variant=destructive]:focus:text-destructive dark:data-[variant=destructive]:focus:bg-destructive/15 data-disabled:pointer-events-none data-disabled:opacity-50 [&_[data-icon]]:text-muted-foreground focus:[&_[data-icon]]:text-accent-foreground data-[variant=destructive]:[&_[data-icon]]:text-destructive data-[variant=destructive]:focus:[&_[data-icon]]:text-destructive [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5 data-[variant=destructive]:*:[svg]:text-destructive",
				className,
			)}
			{...props}
		/>
	);
}

function DropdownMenuSub({ actionsRef, ...props }: MenuPrimitive.SubmenuRoot.Props) {
	// Orchbee adaptation: it is one of the `OpenPopups` of its own, beside the menu it opens from.
	const { actions, close } = usePopupActions(actionsRef);
	return (
		<PopupCloseContext value={close}>
			<MenuPrimitive.SubmenuRoot data-slot='dropdown-menu-sub' actionsRef={actions} {...props} />
		</PopupCloseContext>
	);
}

function DropdownMenuSubTrigger({
	className,
	inset,
	disclosure = true,
	children,
	...props
}: MenuPrimitive.SubmenuTrigger.Props & {
	inset?: boolean;
	/**
	 * Orchbee adaptation: `false` drops the trailing arrow, for a row whose own command runs on a
	 * press and whose submenu opens from a mark the row shows itself.
	 */
	disclosure?: boolean;
}) {
	return (
		<MenuPrimitive.SubmenuTrigger
			data-slot='dropdown-menu-sub-trigger'
			data-inset={inset}
			className={cn(
				"flex min-h-7 cursor-default items-center gap-1.5 rounded-sm px-1.5 py-1 [font:var(--ob-sys-typography-control-sm)] outline-hidden select-none focus:bg-accent focus:text-accent-foreground not-data-[variant=destructive]:focus:**:text-accent-foreground data-inset:pl-7 data-popup-open:bg-accent data-popup-open:text-accent-foreground data-open:bg-accent data-open:text-accent-foreground [&_[data-icon]]:text-muted-foreground focus:[&_[data-icon]]:text-accent-foreground data-popup-open:[&_[data-icon]]:text-accent-foreground data-open:[&_[data-icon]]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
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
		</MenuPrimitive.SubmenuTrigger>
	);
}

function DropdownMenuSubContent({
	align = 'start',
	alignOffset = -3,
	side = 'right',
	sideOffset = 0,
	className,
	...props
}: React.ComponentProps<typeof DropdownMenuContent>) {
	return (
		<DropdownMenuContent
			data-slot='dropdown-menu-sub-content'
			className={cn(
				'rounded-lg bg-popover p-1 text-popover-foreground shadow-(--ob-sys-shadow-overlay) ring-1 ring-border duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
				className,
			)}
			align={align}
			alignOffset={alignOffset}
			side={side}
			sideOffset={sideOffset}
			{...props}
		/>
	);
}

function DropdownMenuCheckboxItem({
	className,
	children,
	checked,
	inset,
	...props
}: MenuPrimitive.CheckboxItem.Props & {
	inset?: boolean;
}) {
	return (
		<MenuPrimitive.CheckboxItem
			data-slot='dropdown-menu-checkbox-item'
			data-inset={inset}
			className={cn(
				"relative flex min-h-7 cursor-default items-center gap-1.5 rounded-sm py-1 pr-8 pl-1.5 [font:var(--ob-sys-typography-control-sm)] outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_[data-icon]]:text-muted-foreground focus:[&_[data-icon]]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
				className,
			)}
			checked={checked}
			{...props}
		>
			<span className='pointer-events-none absolute right-2 flex [&_[data-icon]]:text-foreground!'>
				<MenuPrimitive.CheckboxItemIndicator>
					<ProductIcon name='check' />
				</MenuPrimitive.CheckboxItemIndicator>
			</span>
			{children}
		</MenuPrimitive.CheckboxItem>
	);
}

function DropdownMenuRadioGroup({ ...props }: MenuPrimitive.RadioGroup.Props) {
	return <MenuPrimitive.RadioGroup data-slot='dropdown-menu-radio-group' {...props} />;
}

function DropdownMenuRadioItem({
	className,
	children,
	inset,
	...props
}: MenuPrimitive.RadioItem.Props & {
	inset?: boolean;
}) {
	return (
		<MenuPrimitive.RadioItem
			data-slot='dropdown-menu-radio-item'
			data-inset={inset}
			className={cn(
				"relative flex min-h-7 cursor-default items-center gap-1.5 rounded-sm py-1 pr-8 pl-1.5 [font:var(--ob-sys-typography-control-sm)] outline-hidden select-none focus:bg-accent focus:text-accent-foreground data-inset:pl-7 data-disabled:pointer-events-none data-disabled:opacity-50 [&_[data-icon]]:text-muted-foreground focus:[&_[data-icon]]:text-accent-foreground [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
				className,
			)}
			{...props}
		>
			<span className='pointer-events-none absolute right-2 flex [&_[data-icon]]:text-foreground!'>
				<MenuPrimitive.RadioItemIndicator>
					<ProductIcon name='check' />
				</MenuPrimitive.RadioItemIndicator>
			</span>
			{children}
		</MenuPrimitive.RadioItem>
	);
}

function DropdownMenuSeparator({ className, ...props }: MenuPrimitive.Separator.Props) {
	return (
		<MenuPrimitive.Separator
			data-slot='dropdown-menu-separator'
			className={cn('-mx-1 my-1 h-px bg-border', className)}
			{...props}
		/>
	);
}

function DropdownMenuShortcut({ className, ...props }: React.ComponentProps<'span'>) {
	return (
		<span
			data-slot='dropdown-menu-shortcut'
			className={cn(
				'ml-auto shrink-9999 text-end [font:var(--ob-sys-typography-label-sm)] text-muted-foreground group-focus/dropdown-menu-item:text-accent-foreground',
				className,
			)}
			{...props}
		/>
	);
}

export {
	DropdownMenu,
	DropdownMenuTrigger,
	DropdownMenuContent,
	DropdownMenuGroup,
	DropdownMenuLabel,
	DropdownMenuItem,
	DropdownMenuCheckboxItem,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuSeparator,
	DropdownMenuShortcut,
	DropdownMenuSub,
	DropdownMenuSubTrigger,
	DropdownMenuSubContent,
};
