import { Popover as PopoverPrimitive } from '@base-ui/react/popover';

import { cn } from '#lib';

import { OpenPopup, PopupCloseContext, usePopupActions } from '../../open-popups-provider';
import { usePopupContainer } from '../../popup-container-provider';
import { usePopupCollisionPadding } from '../../popup-top-inset-provider';

function Popover({ actionsRef, ...props }: PopoverPrimitive.Root.Props) {
	// Orchbee adaptation: what closes every popup open from a part of the page reaches it through
	// `OpenPopups`.
	const { actions, close } = usePopupActions(actionsRef);
	return (
		<PopupCloseContext value={close}>
			<PopoverPrimitive.Root data-slot='popover' actionsRef={actions} {...props} />
		</PopupCloseContext>
	);
}

function PopoverTrigger({ ...props }: PopoverPrimitive.Trigger.Props) {
	return <PopoverPrimitive.Trigger data-slot='popover-trigger' {...props} />;
}

/*
 * Orchbee adaptation: the popover stands on a menu's surface and layer, opens in the container
 * `PopupContainerProvider` names and keeps a window's top inset free, as a menu does. `anchor` places
 * one that has no trigger of its own, as one a menu's row opens beside the thing it changes, and
 * `collisionAvoidance` keeps one on its side whose height changes while it is open.
 */
function PopoverContent({
	align = 'start',
	alignOffset = 0,
	anchor,
	collisionAvoidance,
	side = 'bottom',
	sideOffset = 4,
	className,
	...props
}: PopoverPrimitive.Popup.Props &
	Pick<
		PopoverPrimitive.Positioner.Props,
		'align' | 'alignOffset' | 'anchor' | 'collisionAvoidance' | 'side' | 'sideOffset'
	>) {
	const collisionPadding = usePopupCollisionPadding();
	const container = usePopupContainer();
	return (
		<PopoverPrimitive.Portal container={container}>
			<OpenPopup />
			<PopoverPrimitive.Positioner
				className='isolate z-(--ob-ref-layer-modal) outline-none'
				align={align}
				alignOffset={alignOffset}
				anchor={anchor}
				collisionAvoidance={collisionAvoidance}
				collisionPadding={collisionPadding}
				side={side}
				sideOffset={sideOffset}
			>
				<PopoverPrimitive.Popup
					data-slot='popover-content'
					className={cn(
						'z-50 max-h-(--available-height) max-w-(--available-width) origin-(--transform-origin) overflow-x-hidden overflow-y-auto rounded-lg bg-popover text-popover-foreground shadow-(--ob-sys-shadow-overlay) ring-1 ring-border duration-100 outline-none data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:overflow-hidden data-closed:fade-out-0 data-closed:zoom-out-95',
						className,
					)}
					{...props}
				/>
			</PopoverPrimitive.Positioner>
		</PopoverPrimitive.Portal>
	);
}

function PopoverTitle({ className, ...props }: PopoverPrimitive.Title.Props) {
	return (
		<PopoverPrimitive.Title
			data-slot='popover-title'
			className={cn('[font:var(--ob-sys-typography-label-md)]', className)}
			{...props}
		/>
	);
}

export { Popover, PopoverContent, PopoverTitle, PopoverTrigger };
