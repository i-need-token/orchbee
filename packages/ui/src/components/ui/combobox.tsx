import { Combobox as ComboboxPrimitive } from '@base-ui/react/combobox';

import { cn } from '#lib';

import { usePopupContainer } from '../../popup-container-provider';
import { usePopupCollisionPadding } from '../../popup-top-inset-provider';
import { ProductIcon } from '../../product-icon';
import { choiceTriggerVariants } from './choice-trigger';

const Combobox = ComboboxPrimitive.Root;

/*
 * Orchbee adaptation: a trigger that stands alone, with the search field inside the list, wears the
 * select trigger's look, so a searchable choice reads like any other choice.
 */
function ComboboxTrigger({
	className,
	children,
	size = 'default',
	...props
}: ComboboxPrimitive.Trigger.Props & {
	size?: 'sm' | 'default';
}) {
	return (
		<ComboboxPrimitive.Trigger
			data-slot='combobox-trigger'
			data-size={size}
			className={cn(choiceTriggerVariants({ size }), className)}
			{...props}
		>
			{children}
			<span className='text-muted-foreground'>
				<ProductIcon name='chevron-down' />
			</span>
		</ComboboxPrimitive.Trigger>
	);
}

/*
 * Orchbee adaptation: a trigger that brings its own look, as an icon button on a row does, for a
 * list that opens below it with its search field inside.
 */
function ComboboxButton(props: ComboboxPrimitive.Trigger.Props) {
	return <ComboboxPrimitive.Trigger data-slot='combobox-button' {...props} />;
}

/*
 * Orchbee adaptation: a search field that heads the list, as in the reference's font list: full
 * width and borderless, divided from the entries by one line, instead of an outlined input group.
 * Its text starts where the entries' text starts.
 */
function ComboboxSearch({ className, ...props }: ComboboxPrimitive.Input.Props) {
	return (
		<ComboboxPrimitive.Input
			data-slot='combobox-search'
			className={cn(
				'h-9 w-full min-w-0 border-b border-border bg-transparent px-2.5 [font:var(--ob-sys-typography-control-sm)] outline-none placeholder:text-muted-foreground pointer-coarse:[font:var(--ob-sys-typography-body-lg)]',
				className,
			)}
			{...props}
		/>
	);
}

/*
 * Orchbee adaptation: the list sits on the modal layer, because a choice opened from a dialog must
 * paint above it, and it may grow wider than its trigger to fit its entries.
 */
function ComboboxContent({
	className,
	side = 'bottom',
	sideOffset = 6,
	align = 'start',
	alignOffset = 0,
	anchor,
	...props
}: ComboboxPrimitive.Popup.Props &
	Pick<
		ComboboxPrimitive.Positioner.Props,
		'side' | 'align' | 'sideOffset' | 'alignOffset' | 'anchor'
	>) {
	const collisionPadding = usePopupCollisionPadding();
	const container = usePopupContainer();
	return (
		<ComboboxPrimitive.Portal container={container}>
			<ComboboxPrimitive.Positioner
				collisionPadding={collisionPadding}
				side={side}
				sideOffset={sideOffset}
				align={align}
				alignOffset={alignOffset}
				anchor={anchor}
				className='isolate z-(--ob-ref-layer-modal)'
			>
				<ComboboxPrimitive.Popup
					data-slot='combobox-content'
					className={cn(
						'group/combobox-content relative max-h-(--available-height) w-max max-w-(--available-width) min-w-(--anchor-width) origin-(--transform-origin) overflow-hidden rounded-lg bg-popover text-popover-foreground shadow-(--ob-sys-shadow-overlay) ring-1 ring-border duration-100 data-[side=bottom]:slide-in-from-top-2 data-[side=inline-end]:slide-in-from-left-2 data-[side=inline-start]:slide-in-from-right-2 data-[side=left]:slide-in-from-right-2 data-[side=right]:slide-in-from-left-2 data-[side=top]:slide-in-from-bottom-2 data-open:animate-in data-open:fade-in-0 data-open:zoom-in-95 data-closed:animate-out data-closed:fade-out-0 data-closed:zoom-out-95',
						className,
					)}
					{...props}
				/>
			</ComboboxPrimitive.Positioner>
		</ComboboxPrimitive.Portal>
	);
}

function ComboboxList({ className, ...props }: ComboboxPrimitive.List.Props) {
	return (
		<ComboboxPrimitive.List
			data-slot='combobox-list'
			className={cn(
				'no-scrollbar max-h-[min(calc(--spacing(72)---spacing(9)),calc(var(--available-height)---spacing(9)))] scroll-py-1 overflow-y-auto overscroll-contain p-1 data-empty:p-0',
				className,
			)}
			{...props}
		/>
	);
}

function ComboboxItem({ className, children, ...props }: ComboboxPrimitive.Item.Props) {
	return (
		<ComboboxPrimitive.Item
			data-slot='combobox-item'
			className={cn(
				"relative flex min-h-7 w-full cursor-default items-center gap-2 rounded-sm py-1 pr-8 pl-1.5 [font:var(--ob-sys-typography-control-sm)] outline-hidden select-none data-highlighted:bg-accent data-highlighted:text-accent-foreground not-data-[variant=destructive]:data-highlighted:**:text-accent-foreground data-disabled:pointer-events-none data-disabled:opacity-50 [&_svg]:pointer-events-none [&_svg]:shrink-0 [&_svg:not([class*='size-'])]:size-3.5",
				className,
			)}
			{...props}
		>
			{children}
			<ComboboxPrimitive.ItemIndicator
				render={
					<span className='pointer-events-none absolute right-2 flex size-4 items-center justify-center' />
				}
			>
				<ProductIcon name='check' />
			</ComboboxPrimitive.ItemIndicator>
		</ComboboxPrimitive.Item>
	);
}

function ComboboxGroup({ className, ...props }: ComboboxPrimitive.Group.Props) {
	return (
		<ComboboxPrimitive.Group data-slot='combobox-group' className={cn(className)} {...props} />
	);
}

/* Orchbee adaptation: a group's label starts on its entries' text, not two pixels past it. */
function ComboboxLabel({ className, ...props }: ComboboxPrimitive.GroupLabel.Props) {
	return (
		<ComboboxPrimitive.GroupLabel
			data-slot='combobox-label'
			className={cn(
				'px-1.5 py-1.5 [font:var(--ob-sys-typography-label-sm)] text-muted-foreground',
				className,
			)}
			{...props}
		/>
	);
}

function ComboboxCollection({ ...props }: ComboboxPrimitive.Collection.Props) {
	return <ComboboxPrimitive.Collection data-slot='combobox-collection' {...props} />;
}

export {
	Combobox,
	ComboboxButton,
	ComboboxContent,
	ComboboxList,
	ComboboxItem,
	ComboboxGroup,
	ComboboxLabel,
	ComboboxCollection,
	ComboboxSearch,
	ComboboxTrigger,
};
