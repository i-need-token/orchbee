import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Dialog, DialogContent, DialogTitle, ProductIcon } from '@orchbee/ui/components';
import { useRef, useState, type ReactNode } from 'react';

import type { ConversationImage } from '../../../../../agent-conversation-model';
import type { ConversationImageNamer } from '../../../../agent-conversation-view-ports';
import type { ConversationContentState } from '../../../../ConversationContents';
import { useConversationView } from '../../contexts/conversation-view-context';
import { useConversationContent } from '../../hooks/useConversationContent';
import { usePicture } from '../../hooks/usePicture';
import { usePictureAddress } from '../../hooks/usePictureAddress';
import { fileName } from '../../utils/conversation-format';
import { isPicture } from '../../utils/message-files';
import { FileChip } from '../file-chip/FileChip';
import styles from './ImageThumbnails.module.css';

interface ImageThumbnailsProps {
	readonly images: readonly ConversationImage[];
	/**
	 * Whose they are: a person's message has its own at the end of the line, an Agent's step at the
	 * start.
	 */
	readonly namedBy: ConversationImageNamer;
	/** What names each image that is a file, where its name alone does not tell it from another's. */
	readonly names?: ReadonlyMap<string, string> | undefined;
}

/**
 * An image as it reads: room kept for it, then the image at a set height, which opens at full size,
 * or `gone` where it cannot be read. Open, the image has the keyboard, so that nothing on it is
 * marked before a person uses Tab.
 */
function Thumbnail({
	content,
	gone,
	name,
}: {
	readonly content: ConversationContentState;
	readonly gone: ReactNode;
	/** The file's name; null for an image that is no file. */
	readonly name: string | null;
}): ReactNode {
	const intl = useOrchbeeIntl();
	const [open, setOpen] = useState(false);
	const large = useRef<HTMLDivElement>(null);
	const picture = content.kind === 'picture' ? content.picture : null;
	const address = usePictureAddress(picture);
	// Data that says it is an image and does not draw as one, as a file cut short.
	const [broken, setBroken] = useState<Blob | null>(null);
	if (content.kind === 'idle' || content.kind === 'loading') {
		return <span className={styles['pending']} />;
	}
	if (picture === null || picture === broken) return gone;
	if (address === null) return <span className={styles['pending']} />;
	const title = name ?? intl.formatMessage(agentConversationMessages.imageTitle);
	return (
		<>
			<button
				aria-label={
					name === null
						? intl.formatMessage(agentConversationMessages.imageOpen)
						: intl.formatMessage(agentConversationMessages.imageOpenNamed, { name })
				}
				className={styles['thumbnail']}
				type='button'
				onClick={() => setOpen(true)}
			>
				<img alt='' className={styles['image']} src={address} onError={() => setBroken(picture)} />
			</button>
			<Dialog open={open} onOpenChange={setOpen}>
				<DialogContent
					className={styles['lightbox']}
					closeLabel={intl.formatMessage(agentConversationMessages.imageClose)}
					initialFocus={large}
					ref={large}
				>
					<DialogTitle className={styles['title']}>{title}</DialogTitle>
					<img alt='' className={styles['full']} src={address} />
				</DialogContent>
			</Dialog>
		</>
	);
}

/** An image the record holds, read once it shows. */
function ContentThumbnail({
	image,
}: {
	readonly image: Extract<ConversationImage, { kind: 'content' }>;
}): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<Thumbnail
			content={useConversationContent(image.reference)}
			gone={
				<span className={styles['gone']}>
					<ProductIcon name='preview' size='menu-leading' />
					{intl.formatMessage(agentConversationMessages.imageGone)}
				</span>
			}
			name={null}
		/>
	);
}

/** A picture on the Agent's computer, read once it shows; its file's chip where it cannot be. */
function FileThumbnail({
	name,
	namedBy,
	path,
}: {
	readonly name: string;
	readonly namedBy: ConversationImageNamer;
	readonly path: string;
}): ReactNode {
	return (
		<Thumbnail
			content={usePicture(path, namedBy)}
			gone={<FileChip inline={false} name={name} path={path} />}
			name={name}
		/>
	);
}

/** An image the record says nothing of but that there was one. */
function NamelessImage(): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<span className={styles['gone']}>
			<ProductIcon name='preview' size='menu-leading' />
			{intl.formatMessage(agentConversationMessages.messageImage)}
		</span>
	);
}

/**
 * The images of a message or a step's result, each a thumbnail at most a set height tall in its own
 * proportions, in room kept for it while it is read so nothing below it moves. One opens at full
 * size; a file that cannot be read as an image here shows as any other file does.
 */
export function ImageThumbnails({ images, namedBy, names }: ImageThumbnailsProps): ReactNode {
	const { ports } = useConversationView();
	return (
		<div className={styles['root']} data-align={namedBy === 'person' ? 'end' : 'start'}>
			{images.map((image, index) => {
				// The images keep their order and have no identity of their own.
				if (image.kind === 'content') return <ContentThumbnail key={index} image={image} />;
				const { path } = image;
				const name = names?.get(path) ?? fileName(path);
				if (name === '') return <NamelessImage key={index} />;
				return ports.readImage !== undefined && isPicture(path) ? (
					<FileThumbnail key={index} name={name} namedBy={namedBy} path={path} />
				) : (
					<FileChip key={index} inline={false} name={name} path={path} />
				);
			})}
		</div>
	);
}
