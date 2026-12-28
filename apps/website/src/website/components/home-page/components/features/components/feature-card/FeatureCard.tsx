import type { ReactElement } from 'react';

import { CardWords } from '../card-words/CardWords';
import { ClientPicture } from '../client-picture/ClientPicture';
import { CLIENT_PICTURES, type ClientPictureName } from '../client-picture/client-pictures';
import styles from './FeatureCard.module.css';

/** One of the cards that stand side by side: two sentences over a screenshot of the client. The card has
 * the ground of the client's default theme, or a light shade of the ground of the one it wears there. */
export function FeatureCard({
	title,
	lead,
	name,
	picture,
}: {
	title: string;
	lead: string;
	name: ClientPictureName;
	/** What the screenshot shows, for someone who does not see it. */
	picture: string;
}): ReactElement {
	return (
		<article
			className={styles['card']}
			data-theme='light'
			data-color-theme={CLIENT_PICTURES[name].theme}
		>
			<CardWords title={title} lead={lead} />
			<div className={styles['picture']}>
				<ClientPicture name={name} label={picture} />
			</div>
		</article>
	);
}
