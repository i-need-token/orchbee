import {
	Popover,
	PopoverContent,
	PopoverTrigger,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useEffect, useRef, useState, type ReactNode } from 'react';

import { ACCENT_COLORS } from '../../../accent-color';
import { ColorPicker, shownCssColor, useColorPickerMessages } from '../../../color-picker';
import styles from './AccentColorPickerButton.module.css';

/** Where the screen cannot say which color the theme brings along, the picker opens on this one. */
const UNREAD_COLOR = '#808080';

/**
 * How long a color rests before the window tries it on. The whole window takes about a tenth of a
 * second to change its color, which would hold back a thumb that is still moving.
 */
const REST_MS = 120;

/** Every hue in one round, in the tones of the ready colors beside it. */
const HUES = ACCENT_COLORS.flatMap(({ color, id }) => (id === 'ink' ? [] : [color]));
const WHEEL = `conic-gradient(from 20deg, ${[...HUES, ...HUES.slice(0, 1)].join(', ')})`;

interface AccentColorPickerButtonProps {
	/** The theme color shown now, `auto` or `#rrggbb`, which the picker starts from. */
	readonly accentColor: string;
	/** The person's own color as the theme on show wears it; null while it is not in use. */
	readonly custom: string | null;
	readonly disabled: boolean;
	readonly name: string;
	/** Takes a color that the hand rests on, before it lets go. */
	readonly onRestingColor: (color: string) => void;
	/** Takes the color a person stopped at. */
	readonly onSettledColor: (color: string) => void;
}

/** Any other theme color: a disc of every hue that opens the picker, around the color it gave. */
export function AccentColorPickerButton({
	accentColor,
	custom,
	disabled,
	name,
	onRestingColor,
	onSettledColor,
}: AccentColorPickerButtonProps): ReactNode {
	const messages = useColorPickerMessages();
	const [open, setOpen] = useState(false);
	const [start, setStart] = useState(UNREAD_COLOR);
	const [picked, setPicked] = useState<string | null>(null);
	const popup = useRef<HTMLDivElement>(null);
	useEffect(() => {
		if (picked === null) return;
		const timer = setTimeout(() => onRestingColor(picked), REST_MS);
		return () => clearTimeout(timer);
	}, [onRestingColor, picked]);
	return (
		<Popover
			open={open && !disabled}
			onOpenChange={(next) => {
				setPicked(null);
				if (next) {
					setStart(
						accentColor === 'auto'
							? (shownCssColor('var(--ob-sys-color-action-primary)') ?? UNREAD_COLOR)
							: accentColor,
					);
				}
				setOpen(next);
			}}
		>
			<Tooltip>
				<TooltipTrigger
					render={
						<PopoverTrigger
							aria-label={name}
							className={styles['trigger']}
							data-custom={custom !== null || undefined}
							disabled={disabled}
							type='button'
						>
							<span
								className={styles['wheel']}
								style={{
									'--ob-comp-settings-accent-color': custom ?? undefined,
									'--ob-comp-settings-accent-color-wheel': WHEEL,
								}}
							/>
						</PopoverTrigger>
					}
				/>
				<TooltipContent side='top'>{name}</TooltipContent>
			</Tooltip>
			<PopoverContent
				align='end'
				aria-label={name}
				className={styles['popup']}
				data-slot='color-picker'
				initialFocus={() => popup.current?.querySelector<HTMLElement>('[data-color-area]') ?? true}
				ref={popup}
			>
				<ColorPicker
					color={picked ?? start}
					messages={messages}
					onColor={setPicked}
					onSettledColor={onSettledColor}
				/>
			</PopoverContent>
		</Popover>
	);
}
