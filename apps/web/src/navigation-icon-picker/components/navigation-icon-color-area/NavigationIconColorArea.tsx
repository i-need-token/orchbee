import type { KeyboardEvent, ReactNode } from 'react';

import type { NavigationIconHsv } from '../../../navigation-icon';
import { useDragShares } from '../../hooks/useDragShares';
import styles from './NavigationIconColorArea.module.css';

/** Half the thumb's 12 px, which it keeps clear at each edge of the area. */
const THUMB_INSET = 6;

function within(share: number): number {
	return Math.min(1, Math.max(0, share));
}

interface NavigationIconColorAreaProps {
	readonly color: string;
	readonly hsv: NavigationIconHsv;
	readonly label: string;
	/** Where the color stands, for assistive technology. */
	readonly valueText: string;
	readonly onHsv: (hsv: NavigationIconHsv) => void;
}

/**
 * The area of one hue: from white on the left to the full color on the right, and down to black. A
 * press or a drag picks how saturated and how bright the icon's color is, and the arrow keys move it
 * by small steps, larger ones with Shift.
 */
export function NavigationIconColorArea({
	color,
	hsv,
	label,
	valueText,
	onHsv,
}: NavigationIconColorAreaProps): ReactNode {
	const drag = useDragShares(
		(across, down) => onHsv({ ...hsv, saturation: across, value: 1 - down }),
		THUMB_INSET,
	);
	const onKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		const step = event.shiftKey ? 0.1 : 0.02;
		let { saturation, value } = hsv;
		switch (event.key) {
			case 'ArrowLeft':
				saturation -= step;
				break;
			case 'ArrowRight':
				saturation += step;
				break;
			case 'ArrowDown':
				value -= step;
				break;
			case 'ArrowUp':
				value += step;
				break;
			default:
				return;
		}
		event.preventDefault();
		onHsv({ ...hsv, saturation: within(saturation), value: within(value) });
	};
	return (
		<div
			aria-label={label}
			aria-valuemax={100}
			aria-valuemin={0}
			aria-valuenow={Math.round(hsv.saturation * 100)}
			aria-valuetext={valueText}
			className={styles['root']}
			role='slider'
			style={{
				'--ob-comp-navigation-icon-picker-area': `linear-gradient(to top, #000, rgb(0 0 0 / 0)), linear-gradient(to right, #fff, hsl(${hsv.hue} 100% 50%))`,
				'--ob-comp-navigation-icon-picker-color': color,
				'--ob-comp-navigation-icon-picker-saturation': String(hsv.saturation),
				'--ob-comp-navigation-icon-picker-value': String(hsv.value),
			}}
			tabIndex={0}
			onKeyDown={onKeyDown}
			onPointerDown={drag.onPointerDown}
			onPointerMove={drag.onPointerMove}
		>
			<span className={styles['thumb']} />
		</div>
	);
}
