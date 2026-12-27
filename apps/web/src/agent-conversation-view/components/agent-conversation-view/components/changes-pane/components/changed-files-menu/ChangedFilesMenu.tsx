import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuTrigger,
	ProductIcon,
} from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import { useRef, type ReactNode, type RefObject } from 'react';

import type { ChangedFile } from '../../../../../../../agent-conversation-policy';
import { LineCounts } from '../../../line-counts/LineCounts';
import styles from './ChangedFilesMenu.module.css';

interface ChangedFilesMenuProps {
	readonly files: readonly ChangedFile[];
	/** How many files changed, which the menu opens from. */
	readonly title: string;
	/** What takes the keys once a file is chosen: the part that scrolls to it. */
	readonly room: RefObject<HTMLElement | null>;
	readonly onChoose: (path: string) => void;
}

/** The pane's title, which lists the files to go to where there are more than one. */
export function ChangedFilesMenu({
	files,
	onChoose,
	room,
	title,
}: ChangedFilesMenuProps): ReactNode {
	const intl = useOrchbeeIntl();
	const chosen = useRef(false);
	if (files.length < 2) return <h2 className={styles['title']}>{title}</h2>;
	return (
		<DropdownMenu>
			<DropdownMenuTrigger className={styles['trigger']} render={<button type='button' />}>
				<span className={styles['words']}>{title}</span>
				<ProductIcon name='chevron-down' size='disclosure' />
			</DropdownMenuTrigger>
			<DropdownMenuContent
				align='start'
				aria-label={intl.formatMessage(agentConversationMessages.changesFiles)}
				className={styles['menu']}
				finalFocus={() => {
					const goes = chosen.current;
					chosen.current = false;
					return goes ? room.current : true;
				}}
			>
				{files.map(({ added, path, place, removed }) => (
					<DropdownMenuItem
						key={path}
						onClick={() => {
							chosen.current = true;
							onChoose(path);
						}}
					>
						<FileIcon name={place.name} path={path} />
						<span className={styles['file']}>
							<span className={styles['name']}>{place.name}</span>
							{place.directory === '' ? null : (
								<span className={styles['directory']}>
									{place.directory.replace(/[\\/]$/u, '')}
								</span>
							)}
						</span>
						<LineCounts added={added} removed={removed} />
					</DropdownMenuItem>
				))}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
