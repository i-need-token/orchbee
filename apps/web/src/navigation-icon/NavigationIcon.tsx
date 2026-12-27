import { SymbolIcon } from '@orchbee/ui/symbol-icon';
import type { ReactNode } from 'react';

import type { NavigationIconView } from './navigation-icon-choice';
import { navigationIconColors } from './navigation-icon-color';
import { navigationIconLetterSetting } from './navigation-icon-letters';
import { navigationIconShapePaths } from './navigation-icon-shape';
import styles from './NavigationIcon.module.css';

/**
 * The units a tile's letters are drawn in: with this much room around the icon's sixteen, two letters
 * stand on the 28 px tile at the small label size.
 */
const TILE_VIEW_BOX = '-1.6 -1.6 19.2 19.2';

function NavigationIconPicture({
	short,
	tile,
	view,
}: {
	readonly short: boolean;
	readonly tile: boolean;
	readonly view: NavigationIconView;
}): ReactNode {
	switch (view.kind) {
		case 'emoji':
			return (
				<svg className={styles['picture']} viewBox='0 0 16 16'>
					<text dominantBaseline='central' fontSize='12.4' textAnchor='middle' x='8' y='8.4'>
						{view.emoji}
					</text>
				</svg>
			);
		case 'image':
			return <img alt='' className={styles['image']} draggable={false} src={view.source} />;
		case 'letters': {
			// Beside a Project's name the icon is too small for two letters.
			const text = short ? ([...view.text][0] ?? view.text) : view.text;
			const { baseline, size } = navigationIconLetterSetting(text);
			return (
				<svg className={styles['picture']} viewBox={tile ? TILE_VIEW_BOX : '0 0 16 16'}>
					<text
						className={styles['letters']}
						fontSize={size}
						textAnchor='middle'
						x='8'
						y={baseline}
					>
						{text}
					</text>
				</svg>
			);
		}
		case 'shape': {
			const paths = navigationIconShapePaths(view.shape);
			if (paths === null) return null;
			return (
				<svg className={styles['picture']} viewBox='0 0 16 16'>
					<path className={styles['shape']} d={paths.strong} />
					<path className={styles['shape']} d={paths.soft} fillOpacity='0.5' />
				</svg>
			);
		}
		case 'symbol':
			return (
				<span className={styles['symbol']}>
					<SymbolIcon name={view.symbol} />
				</span>
			);
	}
}

interface NavigationIconProps {
	/**
	 * In the color of the text around it instead of its own, and without a tile: one a person may
	 * choose, beside the chosen one, which alone looks as the icon will.
	 */
	readonly plain?: boolean | undefined;
	/**
	 * `row` beside a Workspace's name and `heading` beside a Project's, where letters keep only their
	 * first; `inline` among other icons, as in a menu or a list of results; `option` and `preview`
	 * where a person chooses; `tile` where it stands for a Project without its name.
	 */
	readonly size?: 'heading' | 'inline' | 'option' | 'preview' | 'row' | 'tile';
	readonly view: NavigationIconView;
}

/**
 * The icon of a Project or a Workspace: letters in the icon's own color on a light tile of that
 * color, which sets them apart from the name beside them; a symbol or a drawn shape in that color
 * with nothing behind it; an emoji in its colors; or a person's own picture. A theme shows the color
 * as chosen where that reads there, and the nearest color that reads where it would not. The icon
 * stands beside the name it belongs to, or in a control that says it, so assistive technology passes
 * it over.
 */
export function NavigationIcon({
	plain = false,
	size = 'row',
	view,
}: NavigationIconProps): ReactNode {
	// An emoji and a picture have their own colors, and a plain icon those of the text around it.
	const colors =
		plain || view.kind === 'emoji' || view.kind === 'image'
			? undefined
			: navigationIconColors(view.color, view.kind === 'letters');
	return (
		<span
			aria-hidden='true'
			className={styles['root']}
			data-kind={view.kind}
			data-plain={plain || undefined}
			data-size={size}
			data-slot='navigation-icon'
			style={{
				'--ob-comp-navigation-icon-color-on-dark': colors?.onDark,
				'--ob-comp-navigation-icon-color-on-light': colors?.onLight,
				'--ob-comp-navigation-icon-tile-on-dark': colors?.tileOnDark,
				'--ob-comp-navigation-icon-tile-on-light': colors?.tileOnLight,
			}}
		>
			<NavigationIconPicture short={size === 'heading'} tile={size === 'tile'} view={view} />
		</span>
	);
}
