import { Button } from '@orchbee/ui/components';
import type { PointerEvent, ReactNode } from 'react';

import { randomColor } from '../color';
import type { ColorPickerMessages } from './color-picker-messages';
import { ColorPickerFields } from './components/color-picker-fields/ColorPickerFields';
import { useColorHsv } from './hooks/useColorHsv';
import { useSettledColor } from './hooks/useSettledColor';
import styles from './ColorPicker.module.css';

interface ColorPickerProps {
	/** The color shown, `#rrggbb`. */
	readonly color: string;
	readonly messages: ColorPickerMessages;
	/** Takes each change at once; the caller shows it by giving it back as `color`. */
	readonly onColor: (color: string) => void;
	/**
	 * Takes the color a person stopped at, for a caller that saves it: when the pointer lets go of
	 * the area or the strip, after a short pause of the keys, and as the picker goes away.
	 */
	readonly onSettledColor?: ((color: string) => void) | undefined;
}

/**
 * Any color: typed or pasted as `#rrggbb`, taken from the strip of hues and the area for saturation
 * and brightness, or at random by the rules for a color nobody named. Every change applies at once.
 */
export function ColorPicker({
	color,
	messages,
	onColor,
	onSettledColor,
}: ColorPickerProps): ReactNode {
	const settled = useSettledColor(onSettledColor);
	const change = (next: string): void => {
		onColor(next);
		settled.change(next);
	};
	const [hsv, changeHsv] = useColorHsv(color, change);
	const onPointerDown = (event: PointerEvent<HTMLDivElement>): void => {
		// Only the area and the strip are dragged; they hold the pointer, so it lets go here.
		if (event.target instanceof Element && event.target.closest('[role="slider"]') !== null) {
			settled.hold();
		}
	};
	return (
		<div
			className={styles['root']}
			onPointerCancel={settled.release}
			onPointerDownCapture={onPointerDown}
			onPointerUp={settled.release}
		>
			<ColorPickerFields
				color={color}
				hsv={hsv}
				messages={messages}
				onColor={change}
				onHsv={changeHsv}
			/>
			<div className={styles['actions']}>
				<Button size='xs' variant='ghost' onClick={() => change(randomColor(color))}>
					{messages.random}
				</Button>
			</div>
		</div>
	);
}
