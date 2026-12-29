import type * as React from 'react';

import { PRODUCT_MARK } from '../../../../utils/product-mark';
import styles from './RailMark.module.css';

/** The product's mark, which has its own colors in every theme. */
export function RailMark(): React.ReactNode {
	return (
		<svg
			aria-hidden='true'
			className={styles['root']}
			viewBox={`0 0 ${PRODUCT_MARK.size} ${PRODUCT_MARK.size}`}
		>
			{PRODUCT_MARK.shapes.map(({ d, fill }) => (
				<path key={fill} d={d} fill={fill} fillRule='evenodd' />
			))}
		</svg>
	);
}
