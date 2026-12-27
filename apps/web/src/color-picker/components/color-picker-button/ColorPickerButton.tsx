import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	Popover,
	PopoverContent,
	PopoverTrigger,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useLayoutEffect, useRef, useState, type ReactNode } from 'react';

import { parseColor } from '../../../color';
import type { ColorPickerMessages } from '../../color-picker-messages';
import { ColorPicker } from '../color-picker/ColorPicker';
import { shownColor } from '../../shown-color';
import styles from './ColorPickerButton.module.css';

/** What the picker opens on where the screen cannot say which color a token shows. */
const UNREAD_COLOR = '#808080';

interface ColorPickerButtonProps {
	/** The edge of the swatch the picker lines up with: its own end where it stands at a row's end. */
	readonly align?: 'end' | 'start' | undefined;
	/** `#rrggbb`, or any other CSS color, which the picker reads as the screen shows it. */
	readonly color: string;
	readonly disabled?: boolean | undefined;
	readonly messages: ColorPickerMessages;
	/** Takes each change at once. */
	readonly onColor?: ((color: string) => void) | undefined;
	/** Takes the color a person stopped at, as `ColorPicker` settles it. */
	readonly onSettledColor?: ((color: string) => void) | undefined;
}

/**
 * A color as a round swatch that opens the picker beside it. Its name is the color's value. The
 * swatch and the picker follow a change at once, before the caller has given it back.
 */
export function ColorPickerButton({
	align = 'end',
	color,
	disabled = false,
	messages,
	onColor,
	onSettledColor,
}: ColorPickerButtonProps): ReactNode {
	const [open, setOpen] = useState(false);
	// A change shows until the caller's color moves on from the one it was made over.
	const [picked, setPicked] = useState<{ readonly over: string; readonly color: string } | null>(
		null,
	);
	const [read, setRead] = useState<string | null>(null);
	const swatch = useRef<HTMLSpanElement>(null);
	const popup = useRef<HTMLDivElement>(null);
	const shown = picked !== null && picked.over === color ? picked.color : color;
	const value = parseColor(shown);
	const readSwatch = useMemoizedFn(() => {
		if (value === null && swatch.current !== null) setRead(shownColor(swatch.current));
	});
	useLayoutEffect(() => readSwatch(), [readSwatch, shown]);
	const hex = value ?? read ?? UNREAD_COLOR;
	return (
		<Popover
			open={open && !disabled}
			onOpenChange={(next) => {
				// A theme may have changed since the color was read.
				if (next) {
					setPicked(null);
					readSwatch();
				}
				setOpen(next);
			}}
		>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger
							aria-label={hex}
							className={styles['trigger']}
							disabled={disabled}
							type='button'
						>
							<span
								ref={swatch}
								className={styles['swatch']}
								style={{ '--ob-comp-color-picker-color': shown }}
							/>
						</PopoverTrigger>
					}
				/>
				<TooltipContent side='top'>{hex}</TooltipContent>
			</Tooltip>
			<PopoverContent
				align={align}
				aria-label={messages.color}
				className={styles['popup']}
				data-slot='color-picker'
				initialFocus={() => popup.current?.querySelector<HTMLElement>('[data-color-area]') ?? true}
				ref={popup}
			>
				<ColorPicker
					color={hex}
					messages={messages}
					onColor={(next) => {
						setPicked({ color: next, over: color });
						onColor?.(next);
					}}
					onSettledColor={onSettledColor}
				/>
			</PopoverContent>
		</Popover>
	);
}
