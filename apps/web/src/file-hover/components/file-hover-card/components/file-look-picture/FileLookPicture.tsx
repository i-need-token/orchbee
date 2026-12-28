import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { shortFileSizeText } from '../../../../../code-editor';
import type { FileLookContent } from '../../../../file-look';
import styles from './FileLookPicture.module.css';

interface FileLookPictureProps {
	readonly content: Extract<FileLookContent, { readonly kind: 'picture' }>;
}

/** A picture as a file holds it, with how many pixels it has and what the file weighs. */
export function FileLookPicture({
	content: { address, height, pixels, size, width },
}: FileLookPictureProps): ReactNode {
	const intl = useOrchbeeIntl();
	const weight = shortFileSizeText(intl, size);
	return (
		<>
			<span className={styles['ground']}>
				<img
					alt=''
					className={styles['picture']}
					decoding='async'
					height={height}
					src={address}
					width={width}
				/>
			</span>
			<span className={styles['foot']}>
				{pixels === null
					? weight
					: intl.formatMessage(fileOverlayMessages.lookPicture, {
							height: pixels.height,
							size: weight,
							width: pixels.width,
						})}
			</span>
		</>
	);
}
