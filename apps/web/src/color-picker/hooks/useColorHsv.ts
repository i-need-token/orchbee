import { useMemoizedFn } from '@orchbee/foundation/react';
import { useState } from 'react';

import { colorHsv, hsvColor, type Hsv } from '../../color';

/**
 * A color as a color area shows it, and the way to change it there. A grey has no hue and black
 * neither hue nor saturation, so what a person last set is kept for as long as it still gives the
 * color shown: the hue strip and the area then stay where they were left.
 */
export function useColorHsv(
	color: string,
	onColor: (color: string) => void,
): readonly [Hsv, (next: Hsv) => void] {
	const [kept, setKept] = useState<Hsv | null>(null);
	const hsv = kept !== null && hsvColor(kept) === color ? kept : colorHsv(color);
	const change = useMemoizedFn((next: Hsv) => {
		setKept(next);
		onColor(hsvColor(next));
	});
	return [hsv, change];
}
