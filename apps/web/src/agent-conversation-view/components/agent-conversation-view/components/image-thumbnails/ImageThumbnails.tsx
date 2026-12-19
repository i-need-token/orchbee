import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Dialog, DialogContent, DialogTitle, ProductIcon } from '@orchbee/ui/components';
import { useState, type ReactNode } from 'react';

import type { ConversationImage } from '../../../../../agent-conversation-model';
import { withoutDirectionControls } from '../../../../../agent-conversation-policy';
import { useConversationContent } from '../../hooks/useConversationContent';
import { fileName } from '../../utils/conversation-format';
import styles from './ImageThumbnails.module.css';

interface ImageThumbnailsProps {
	readonly images: readonly ConversationImage[];
	/** Which side they line up on: the end for a person's message, the start for a step's result. */
	readonly align: 'end' | 'start';
}

/** Only an image's own data shows, never an address that would fetch something. */
const IMAGE_DATA = /^data:image\/[\w.+-]+[;,]/u;

/** An image the record holds, read once it shows, which opens at full size. */
function ContentThumbnail({
	image,
}: {
	readonly image: Extract<ConversationImage, { kind: 'content' }>;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const [open, setOpen] = useState(false);
	const content = useConversationContent(image.reference);
	if (content.kind === 'idle' || content.kind === 'loading') {
		return <span className={styles['pending']} />;
	}
	if (content.kind === 'unreadable' || !IMAGE_DATA.test(content.text)) {
		return (
			<span className={styles['gone']}>
				<ProductIcon name='preview' size='menu-leading' />
				{intl.formatMessage(agentConversationMessages.imageGone)}
			</span>
		);
	}
	const title = intl.formatMessage(agentConversationMessages.imageTitle);
	return (
		<>
			<button
				aria-label={intl.formatMessage(agentConversationMessages.imageOpen)}
				className={styles['thumbnail']}
				type='button'
				onClick={() => setOpen(true)}
			>
				<img alt='' className={styles['image']} src={content.text} />
			</button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					className={styles['lightbox']}
					closeLabel={intl.formatMessage(agentConversationMessages.imageClose)}
				>
					<DialogTitle className={styles['title']}>{title}</DialogTitle>
					<img alt='' className={styles['full']} src={content.text} />
				</DialogContent>
			</Dialog>
		</>
	);
}

/** An image the record names only by its file, which shows the file's name. */
function FileImage({ path }: { readonly path: string }): ReactNode {
	const intl = useOrchbeeIntl();
	const name = fileName(path);
	return (
		<span className={styles['file']}>
			<ProductIcon name='preview' size='menu-leading' />
			{name === ''
				? intl.formatMessage(agentConversationMessages.messageImage)
				: withoutDirectionControls(name)}
		</span>
	);
}

/**
 * The images of a message or a step's result, each a thumbnail at most a set height tall in its own
 * proportions, in room kept for it while it is read so nothing below it moves. One opens at full
 * size; an image the record only names by its file shows the file's name.
 */
export function ImageThumbnails({ align, images }: ImageThumbnailsProps): ReactNode {
	return (
		<div className={styles['root']} data-align={align}>
			{images.map((image, index) =>
				image.kind === 'content' ? (
					// The images keep their order and have no identity of their own.
					<ContentThumbnail key={index} image={image} />
				) : (
					<FileImage key={index} path={image.path} />
				),
			)}
		</div>
	);
}
