import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import type { ReactNode } from 'react';

import { withoutDirectionControls } from '../../../../../agent-conversation-policy';
import { linkEvents } from '../../../../../link-bar';
import { markdownFileAddress } from '../../../../../markdown-preview';
import { useConversationView } from '../../contexts/conversation-view-context';
import styles from './FileChip.module.css';

interface FileChipProps {
	/** The file's path as the message names it. */
	readonly path: string;
	/** What names it: its name, with the folders that keep it apart from the message's other files. */
	readonly name: string;
	/** Whether it stands among the message's words, rather than above the message with the others. */
	readonly inline: boolean;
}

/**
 * A file or a folder a person's message names: its icon and its name, which is a link to it, with the
 * list's file menu on its context menu. The application's look into the file shows on hover, and the
 * whole path of a folder or where there is no such look.
 */
export function FileChip({ inline, name, path }: FileChipProps): ReactNode {
	const { followFile, ports } = useConversationView();
	const events = linkEvents((choice) => followFile(path, choice));
	const isFolder = /[\\/]$/u.test(path);
	const last =
		path
			.split(/[\\/]/u)
			.filter((part) => part !== '')
			.at(-1) ?? path;
	const chip = (
		<button
			className={styles['root']}
			data-file-link={isFolder ? undefined : markdownFileAddress(path)}
			data-file-path={path}
			data-inline={inline ? '' : undefined}
			type='button'
			onAuxClick={events.onAuxClick}
			onClick={events.onClick}
			onKeyDown={events.onKeyDown}
			onMouseDown={events.onMouseDown}
		>
			{isFolder ? (
				<ProductIcon name='folder' size='menu-leading' />
			) : (
				<FileIcon name={last} path={path} />
			)}
			<span className={styles['name']} dir='auto'>
				{withoutDirectionControls(name)}
			</span>
		</button>
	);
	if (!isFolder && ports.hoverFile !== undefined) return chip;
	return (
		<Tooltip>
			<TooltipTrigger render={chip} />
			<TooltipContent>{withoutDirectionControls(path)}</TooltipContent>
		</Tooltip>
	);
}
