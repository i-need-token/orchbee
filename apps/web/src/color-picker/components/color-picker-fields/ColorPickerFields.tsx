import type { ReactNode } from 'react';

import type { Hsv } from '../../../color';
import type { ColorPickerMessages } from '../../color-picker-messages';
import { ColorArea } from '../color-area/ColorArea';
import { ColorField } from '../color-field/ColorField';

interface ColorPickerFieldsProps {
	/** Whether the area for saturation and brightness shows, where the row can open and close it. */
	readonly areaOpen?: boolean | undefined;
	readonly color: string;
	/** The color as the area shows it, from `useColorHsv`. */
	readonly hsv: Hsv;
	readonly messages: ColorPickerMessages;
	/** Makes the area one that opens from the row; without it the area always shows. */
	readonly onAreaOpenChange?: ((open: boolean) => void) | undefined;
	/** Takes a color a person typed. */
	readonly onColor: (color: string) => void;
	/** Takes the color as the area or the strip changed it. */
	readonly onHsv: (hsv: Hsv) => void;
}

/**
 * The row of a color, its digits and every hue, and below it the area for saturation and brightness.
 * The two stand in the layout around them, whose gap parts them.
 */
export function ColorPickerFields({
	areaOpen = false,
	color,
	hsv,
	messages,
	onAreaOpenChange,
	onColor,
	onHsv,
}: ColorPickerFieldsProps): ReactNode {
	return (
		<>
			<ColorField
				areaOpen={areaOpen}
				color={color}
				hsv={hsv}
				messages={messages}
				onAreaOpenChange={onAreaOpenChange}
				onColor={onColor}
				onHsv={onHsv}
			/>
			{onAreaOpenChange === undefined || areaOpen ? (
				<ColorArea
					color={color}
					hsv={hsv}
					label={messages.area}
					valueText={messages.areaValue(hsv.saturation, hsv.value)}
					onHsv={onHsv}
				/>
			) : null}
		</>
	);
}
