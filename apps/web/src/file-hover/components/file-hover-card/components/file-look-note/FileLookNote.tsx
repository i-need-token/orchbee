import {
	fileOverlayMessages as messages,
	useOrchbeeIntl,
	type MessageDescriptor,
} from '@orchbee/i18n';
import type { ReactNode } from 'react';

import { shortFileSizeText } from '../../../../../code-editor';
import type { FileLookContent, FileLookNoteKind } from '../../../../file-look';
import styles from './FileLookNote.module.css';

interface FileLookNoteProps {
	readonly content: Extract<FileLookContent, { readonly kind: 'note' }>;
}

const WORDS: Readonly<Record<FileLookNoteKind, MessageDescriptor>> = {
	archive: messages.lookArchive,
	audio: messages.lookAudio,
	binary: messages.lookBinary,
	empty: messages.lookEmpty,
	pdf: messages.lookPdf,
	program: messages.lookProgram,
	tooLarge: messages.lookTooLarge,
	unreadableImage: messages.lookUnreadableImage,
	video: messages.lookVideo,
};

/** What a file is that the card does not show, and how large it is. */
export function FileLookNote({ content: { note, size } }: FileLookNoteProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<span className={styles['note']}>
			<span>{intl.formatMessage(WORDS[note])}</span>
			{note === 'empty' ? null : (
				<span className={styles['size']}>{shortFileSizeText(intl, size)}</span>
			)}
		</span>
	);
}
