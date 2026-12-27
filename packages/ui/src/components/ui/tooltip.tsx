import { Tooltip as TooltipPrimitive } from '@base-ui/react/tooltip';
import * as React from 'react';

import { cn } from '#lib';

import { usePopupContainer } from '../../popup-container-provider';

/** How long a tooltip waits under the pointer before it opens, unless a provider says otherwise. */
const DEFAULT_DELAY = 700;

const TooltipDelayContext = React.createContext<number | undefined>(undefined);

/*
 * Orchbee adaptation: the provider hands each trigger its hover delay instead of installing Base UI's
 * delay group, which opens the next tooltip at once while one shows and for a moment after it
 * closes. Here every tooltip waits the whole delay, however recently another one showed.
 */
function TooltipProvider({
	children,
	delay = DEFAULT_DELAY,
}: {
	readonly children?: React.ReactNode;
	readonly delay?: number | undefined;
}) {
	return <TooltipDelayContext.Provider value={delay}>{children}</TooltipDelayContext.Provider>;
}

/**
 * The delay a tooltip under the pointer waits before it opens, for one that opens at an anchor
 * rather than through a trigger, as a list's one tooltip for the item under the pointer.
 */
function useTooltipDelay(): number {
	return React.useContext(TooltipDelayContext) ?? DEFAULT_DELAY;
}

function Tooltip({ ...props }: TooltipPrimitive.Root.Props) {
	return <TooltipPrimitive.Root data-slot='tooltip' {...props} />;
}

function TooltipTrigger({ delay, ...props }: TooltipPrimitive.Trigger.Props) {
	const providerDelay = React.useContext(TooltipDelayContext);
	return (
		<TooltipPrimitive.Trigger
			data-slot='tooltip-trigger'
			delay={delay ?? providerDelay}
			{...props}
		/>
	);
}

/*
 * Orchbee adaptation: the tooltip sits on the modal layer, because a control in a dialog explains
 * itself above the dialog, and opens in the container `PopupContainerProvider` names. `anchor`
 * places a tooltip that opens without a trigger. Its surface is the inverse one, which nothing shows
 * through, and a key at its end stands as far from the end as from the edges above and below it.
 */
function TooltipContent({
	className,
	side = 'top',
	sideOffset = 4,
	align = 'center',
	alignOffset = 0,
	anchor,
	children,
	...props
}: TooltipPrimitive.Popup.Props &
	Pick<
		TooltipPrimitive.Positioner.Props,
		'align' | 'alignOffset' | 'anchor' | 'side' | 'sideOffset'
	>) {
	const container = usePopupContainer();
	return (
		<TooltipPrimitive.Portal container={container}>
			<TooltipPrimitive.Positioner
				align={align}
				alignOffset={alignOffset}
				anchor={anchor}
				side={side}
				sideOffset={sideOffset}
				className='isolate z-(--ob-ref-layer-modal)'
			>
				<TooltipPrimitive.Popup
					data-slot='tooltip-content'
					className={cn(
						'z-50 inline-flex min-h-7 w-fit max-w-xs origin-(--transform-origin) items-center gap-1.5 rounded-md bg-(--ob-sys-color-surface-inverse) px-2.5 py-1 [font:var(--ob-sys-typography-label-sm)] text-(--ob-sys-color-text-inverse) has-data-[slot=kbd]:pr-1 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 **:data-[slot=kbd]:relative **:data-[slot=kbd]:isolate **:data-[slot=kbd]:z-50 data-[state=delayed-open]:animate-in data-[state=delayed-open]:fade-in-0 data-[state=delayed-open]:zoom-in-95 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
						className,
					)}
					{...props}
				>
					{children}
				</TooltipPrimitive.Popup>
			</TooltipPrimitive.Positioner>
		</TooltipPrimitive.Portal>
	);
}

export { Tooltip, TooltipTrigger, TooltipContent, TooltipProvider, useTooltipDelay };
