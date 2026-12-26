import { Input, ProductIcon } from '@orchbee/ui/components';
import { useState, type KeyboardEvent, type ReactNode } from 'react';

import { parseNavigationIconColor, type NavigationIconHsv } from '../../../navigation-icon';
import { useDragShares } from '../../hooks/useDragShares';
import styles from './NavigationIconColorField.module.css';

/** Every hue from red around to red, as the strip shows them. */
const HUES = `linear-gradient(to right, ${[0, 60, 120, 180, 240, 300, 360]
	.map((hue) => `hsl(${hue} 100% 50%)`)
	.join(', ')})`;

/** Half the hue thumb's 14 px, which it keeps clear at each end of the strip. */
const THUMB_INSET = 7;

interface NavigationIconColorFieldProps {
	/** Whether the area that picks saturation and brightness shows below. */
	readonly areaOpen: boolean;
	readonly color: string;
	readonly hsv: NavigationIconHsv;
	readonly labels: {
		readonly color: string;
		readonly hex: string;
		readonly hue: string;
	};
	readonly onAreaOpenChange: (open: boolean) => void;
	/** Takes a color a person typed. */
	readonly onColor: (color: string) => void;
	/** Takes the color as the strip changed it. */
	readonly onHsv: (hsv: NavigationIconHsv) => void;
}

/**
 * The icon's color in one row: a sample that opens the area for saturation and brightness, the color
 * as hexadecimal digits, which a person may type or paste, and a strip of every hue. Each change
 * shows at once.
 */
export function NavigationIconColorField({
	areaOpen,
	color,
	hsv,
	labels,
	onAreaOpenChange,
	onColor,
	onHsv,
}: NavigationIconColorFieldProps): ReactNode {
	// While a person types, the field holds their text; otherwise it shows the color.
	const [typed, setTyped] = useState<string | null>(null);
	const settle = (): void => {
		const parsed = typed === null ? null : parseNavigationIconColor(typed);
		if (parsed !== null) onColor(parsed);
		setTyped(null);
	};
	const drag = useDragShares((across) => onHsv({ ...hsv, hue: across * 360 }), THUMB_INSET);
	const onHueKeyDown = (event: KeyboardEvent<HTMLDivElement>): void => {
		if (event.altKey || event.ctrlKey || event.metaKey) return;
		const step = event.shiftKey ? 10 : 2;
		let hue: number;
		switch (event.key) {
			case 'ArrowLeft':
			case 'ArrowDown':
				hue = hsv.hue - step;
				break;
			case 'ArrowRight':
			case 'ArrowUp':
				hue = hsv.hue + step;
				break;
			case 'Home':
				hue = 0;
				break;
			case 'End':
				hue = 360;
				break;
			default:
				return;
		}
		event.preventDefault();
		onHsv({ ...hsv, hue: Math.min(360, Math.max(0, hue)) });
	};
	return (
		<div className={styles['root']}>
			<button
				aria-expanded={areaOpen}
				aria-label={labels.color}
				className={styles['sample']}
				style={{ '--ob-comp-navigation-icon-picker-color': color }}
				type='button'
				onClick={() => onAreaOpenChange(!areaOpen)}
			>
				<span className={styles['dot']} />
				<ProductIcon name='chevron-down' />
			</button>
			<Input
				aria-label={labels.hex}
				autoCapitalize='off'
				autoComplete='off'
				className={styles['hex']}
				spellCheck={false}
				value={typed ?? color}
				onBlur={settle}
				onChange={(event) => {
					const text = event.currentTarget.value;
					setTyped(text);
					// Six digits are a whole color; three may be the first half of six.
					const parsed = parseNavigationIconColor(text);
					if (parsed !== null && text.trim().replace('#', '').length === 6) onColor(parsed);
				}}
				onFocus={(event) => event.currentTarget.select()}
				onKeyDown={(event) => {
					if (event.key === 'Enter') settle();
				}}
			/>
			<div
				aria-label={labels.hue}
				aria-valuemax={360}
				aria-valuemin={0}
				aria-valuenow={Math.round(hsv.hue)}
				className={styles['hues']}
				role='slider'
				style={{
					'--ob-comp-navigation-icon-picker-color': `hsl(${hsv.hue} 100% 50%)`,
					'--ob-comp-navigation-icon-picker-hue': String(hsv.hue / 360),
					'--ob-comp-navigation-icon-picker-hues': HUES,
				}}
				tabIndex={0}
				onKeyDown={onHueKeyDown}
				onPointerDown={drag.onPointerDown}
				onPointerMove={drag.onPointerMove}
			>
				<span className={styles['thumb']} />
			</div>
		</div>
	);
}
