import { PRODUCT_ICON_DRAWINGS, type ProductIconName } from '@orchbee/ui/product-icon-drawings';
import { createElement, type ReactElement } from 'react';

import styles from './ProductIcon.module.css';

export type { ProductIconName };

const SHAPES = /<(?<element>circle|path|rect)\s(?<attributes>[^>]*)\/>/gu;
const ATTRIBUTES = /(?<name>[a-z-]+)="(?<value>[^"]*)"/gu;

/** The name React gives an attribute of a drawing. */
function propertyOf(attribute: string): string {
	return attribute.replaceAll(/-(?<initial>[a-z])/gu, (_, initial: string) =>
		initial.toUpperCase(),
	);
}

/** The shapes of a drawing, black turned into the text color around the icon. */
function shapesOf(source: string): readonly ReactElement[] {
	return [...source.matchAll(SHAPES)].map(({ groups }) => {
		const { attributes = '', element = 'path' } = groups ?? {};
		const drawn = [...attributes.matchAll(ATTRIBUTES)].map(({ groups: attribute }) => {
			const { name = '', value = '' } = attribute ?? {};
			return [propertyOf(name), value === '#000' ? 'currentColor' : value] as const;
		});
		return createElement(element, { key: attributes, ...Object.fromEntries(drawn) });
	});
}

/**
 * One of the product's own icons as it draws them, from the same drawings: 14 px, or 12 px for a
 * disclosure chevron, in the current text color; or 20 px, `large`, beside the page's own words. It is
 * decoration and hidden from assistive technology.
 */
export function ProductIcon({
	name,
	size = 'regular',
}: {
	name: ProductIconName;
	size?: 'regular' | 'disclosure' | 'large';
}): ReactElement {
	return (
		<svg
			className={styles[size]}
			viewBox='0 0 16 16'
			fill='none'
			stroke='currentColor'
			strokeWidth='1.5'
			strokeLinecap='round'
			strokeLinejoin='round'
			aria-hidden='true'
		>
			{shapesOf(PRODUCT_ICON_DRAWINGS[name])}
		</svg>
	);
}
