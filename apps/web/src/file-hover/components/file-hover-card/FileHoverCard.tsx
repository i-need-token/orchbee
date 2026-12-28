import { projectedTerminalMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { AnchoredHoverCard, type HoverCardAnchor } from '@orchbee/ui/components';
import { useMemo, useSyncExternalStore, type ReactNode } from 'react';

import type { FileHover, FileHoverLink } from '../../FileHover';
import { FileLookHead } from './components/file-look-head/FileLookHead';
import { FileLookNote } from './components/file-look-note/FileLookNote';
import { FileLookPicture } from './components/file-look-picture/FileLookPicture';
import { FileLookText } from './components/file-look-text/FileLookText';
import styles from './FileHoverCard.module.css';

interface FileHoverCardProps {
	readonly hover: FileHover;
}

/** How far to the left of the pointer the card of a long link starts at most, in px. */
const POINTER_REACH = 240;

/** The card starts where the link does, or near the pointer on a link longer than the way there. */
function anchorOf({ box, inside, pointerX }: FileHoverLink): HoverCardAnchor {
	const { bottom, right, top } = box;
	const left = Math.max(box.left, (pointerX ?? box.left) - POINTER_REACH);
	return {
		contextElement: inside,
		getBoundingClientRect: () => ({
			bottom,
			height: bottom - top,
			left,
			right,
			top,
			width: right - left,
			x: left,
			y: top,
		}),
	};
}

/**
 * The window's card that looks into the file a link names, above the link or below it: the file's
 * name and folder, and what is in it, a picture, some of its lines, or what kind of file it is. A
 * press on it opens the file as the link does.
 */
export function FileHoverCard({ hover }: FileHoverCardProps): ReactNode {
	const intl = useOrchbeeIntl();
	const view = useSyncExternalStore(hover.subscribe, hover.getSnapshot);
	const link = view?.link;
	const anchor = useMemo(() => (link === undefined ? null : anchorOf(link)), [link]);
	if (view === null || anchor === null) return null;
	const { content, folder, name, path } = view.look;
	return (
		<AnchoredHoverCard
			anchor={anchor}
			focused={false}
			kind='sheet'
			open={view.open}
			side='top'
			onClose={hover.dismiss}
			onPointerInside={hover.pointerInside}
		>
			<button
				aria-label={intl.formatMessage(projectedTerminalMessages.linkOpenFile)}
				className={styles['card']}
				data-kind={content.kind}
				data-slot='file-hover'
				tabIndex={-1}
				type='button'
				onClick={hover.open}
			>
				<FileLookHead folder={folder} name={name} path={path} />
				{content.kind === 'text' ? <FileLookText content={content} /> : null}
				{content.kind === 'picture' ? <FileLookPicture key={path} content={content} /> : null}
				{content.kind === 'note' ? <FileLookNote content={content} /> : null}
			</button>
		</AnchoredHoverCard>
	);
}
