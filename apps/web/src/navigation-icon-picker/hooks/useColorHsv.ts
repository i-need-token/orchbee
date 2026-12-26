import { useMemoizedFn } from '@orchbee/foundation/react';
import { useState } from 'react';

import {
	navigationIconColorHsv,
	navigationIconHsvColor,
	type NavigationIconHsv,
} from '../../navigation-icon';

/**
 * A color as a color area shows it, and the way to change it there. A grey has no hue and black
 * neither hue nor saturation, so what a person last set is kept for as long as it still gives the
 * color shown: the hue strip and the area then stay where they were left.
 */
export function useColorHsv(
	color: string,
	onColor: (color: string) => void,
): readonly [NavigationIconHsv, (next: NavigationIconHsv) => void] {
	const [kept, setKept] = useState<NavigationIconHsv | null>(null);
	const hsv =
		kept !== null && navigationIconHsvColor(kept) === color ? kept : navigationIconColorHsv(color);
	const change = useMemoizedFn((next: NavigationIconHsv) => {
		setKept(next);
		onColor(navigationIconHsvColor(next));
	});
	return [hsv, change];
}
