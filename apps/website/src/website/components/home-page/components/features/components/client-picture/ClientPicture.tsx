import { useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactElement } from 'react';

import styles from './ClientPicture.module.css';
import { CLIENT_PICTURES, clientPictureFile, type ClientPictureName } from './client-pictures';

/** A screenshot of the real client in the page's language, described by `label`. It fills its holder's
 * width, and a narrow one cuts it off rather than making its text too small to read. */
export function ClientPicture({
	name,
	label,
}: {
	name: ClientPictureName;
	label: string;
}): ReactElement {
	const { locale } = useOrchbeeIntl();
	const { fromEnd, goesOn, height, shape, width } = CLIENT_PICTURES[name];
	return (
		<img
			className={styles['picture']}
			src={clientPictureFile(name, locale)}
			width={width}
			height={height}
			alt={label}
			loading='lazy'
			decoding='async'
			data-from-end={fromEnd}
			data-goes-on={goesOn}
			data-shape={shape}
		/>
	);
}
