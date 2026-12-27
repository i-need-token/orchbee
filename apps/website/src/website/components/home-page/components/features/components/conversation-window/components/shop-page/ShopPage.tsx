import type { ReactElement } from 'react';

import chair from './chair.webp';
import lamp from './lamp.webp';
import styles from './ShopPage.module.css';

const ITEMS = [
	{ name: 'Halo lamp', detail: 'Sand, small', price: '€189', photo: lamp },
	{ name: 'Cane folding chair', detail: 'Beech', price: '€149', photo: chair },
] as const;

/** The checkout of an invented shop, in a look of its own: a photograph, what is in the bag, and the
 * card the shop has saved, already chosen. Its words are the shop's own, English in every page
 * language. */
export function ShopPage(): ReactElement {
	return (
		<div className={styles['page']}>
			<img className={styles['photo']} src={lamp} alt='' loading='lazy' decoding='async' />
			<div className={styles['checkout']}>
				<span className={styles['head']}>
					<span className={styles['shop']}>halden</span>
					<span className={styles['quiet']}>Bag, 2</span>
				</span>
				<span className={styles['title']}>Checkout</span>
				{ITEMS.map(({ name, detail, price, photo }) => (
					<span className={styles['item']} key={name}>
						<img
							className={styles['thumbnail']}
							src={photo}
							alt=''
							loading='lazy'
							decoding='async'
						/>
						<Words name={name} detail={detail} />
						{price}
					</span>
				))}
				<span className={styles['total']}>
					Total
					<span>€338</span>
				</span>
				<span className={styles['card']}>
					<span className={styles['chip']} />
					<Words name='•••• 4242' detail='Expires 09/28' />
					<span className={styles['chosen']} />
				</span>
				<span className={styles['pay']}>Pay €338</span>
			</div>
		</div>
	);
}

function Words({ name, detail }: { name: string; detail: string }): ReactElement {
	return (
		<span className={styles['words']}>
			{name}
			<span className={styles['quiet']}>{detail}</span>
		</span>
	);
}
