import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useState, type MouseEvent, type ReactNode, type RefObject } from 'react';

import type { TurnChanges } from '../../../../../agent-conversation-policy';
import type { AskedChanges, ShownChanges } from '../../../../ShownChanges';
import { LineCounts } from '../line-counts/LineCounts';
import styles from './ChangesPane.module.css';
import { ChangedFileSection } from './components/changed-file-section/ChangedFileSection';
import { ChangedFilesMenu } from './components/changed-files-menu/ChangedFilesMenu';
import { useAskedPlace } from './hooks/useAskedPlace';

interface ChangesPaneProps {
	/** The place in the changes the person asked for last. */
	readonly asked: AskedChanges;
	/** Whether the pane stands beside the conversation; else it lies over its list. */
	readonly beside: boolean;
	/** Takes the place asked for in the pane, and which file is in sight. */
	readonly changes: ShownChanges;
	/** What the turn changed, as far as it has gone. */
	readonly told: TurnChanges;
	/** The part that scrolls, which takes the keys. */
	readonly room: RefObject<HTMLDivElement | null>;
	readonly onClose: () => void;
	readonly onContextMenu: (event: MouseEvent<HTMLElement>) => void;
}

const NONE: ReadonlySet<string> = new Set();

function switched(set: ReadonlySet<string>, key: string, on: boolean): ReadonlySet<string> {
	const next = new Set(set);
	if (on) next.add(key);
	else next.delete(key);
	return next;
}

/**
 * What a turn changed, file under file in one place to read through: beside the conversation where
 * there is room, and otherwise over its list with the way back first, while the input box and what
 * the Agent asks stay in reach below. It opens at the file or the change asked for, and follows a
 * turn under way as it changes more. Each file's name stays above its changes as they scroll by, and
 * folds them; the title lists the files to go to.
 */
export function ChangesPane({
	asked,
	beside,
	changes,
	onClose,
	onContextMenu,
	room,
	told,
}: ChangesPaneProps): ReactNode {
	const intl = useOrchbeeIntl();
	/** The files whose changes the person folded, and the changes they show all of. */
	const [folded, setFolded] = useState(NONE);
	const [whole, setWhole] = useState(NONE);
	const { turn } = asked;
	const [opened, setOpened] = useState(asked.serial);
	// Going to a file shows its changes.
	if (opened !== asked.serial) {
		setOpened(asked.serial);
		const key = asked.path === null ? null : `${turn}\n${asked.path}`;
		if (key !== null && folded.has(key)) setFolded(switched(folded, key, false));
	}
	const place = useAskedPlace(room, asked, told, changes);
	const goTo = useMemoizedFn((path: string) => changes.show({ change: null, path, turn }));
	const fold = useMemoizedFn((key: string, open: boolean) =>
		setFolded((current) => switched(current, key, !open)),
	);
	const showAll = useMemoizedFn((key: string, all: boolean) =>
		setWhole((current) => switched(current, key, all)),
	);
	const messages = agentConversationMessages;
	const title = intl.formatMessage(messages.changesTitle, { count: told.files.length });
	const closing = intl.formatMessage(beside ? messages.changesClose : messages.changesBack);
	return (
		<section aria-label={title} className={styles['root']} onContextMenu={onContextMenu}>
			<header className={styles['header']}>
				<Tooltip>
					<TooltipTrigger
						render={
							<Button aria-label={closing} size='icon-sm' variant='ghost' onClick={onClose} />
						}
					>
						<ProductIcon name={beside ? 'close' : 'arrow-left'} />
					</TooltipTrigger>
					<TooltipContent>{closing}</TooltipContent>
				</Tooltip>
				<ChangedFilesMenu files={told.files} room={room} title={title} onChoose={goTo} />
				<span className={styles['counts']}>
					<LineCounts added={told.added} removed={told.removed} />
				</span>
			</header>
			<div
				ref={room}
				className={styles['room']}
				tabIndex={0}
				onKeyDown={place.moved}
				onPointerDown={place.moved}
				onScroll={place.scrolled}
				onTouchMove={place.moved}
				onWheel={place.moved}
			>
				<div ref={place.content}>
					{told.base === null ? null : <p className={styles['base']}>{told.base}</p>}
					{told.files.map((file) => {
						const key = `${turn}\n${file.path}`;
						return (
							<ChangedFileSection
								key={key}
								atOnce={file.path === (asked.path ?? told.files[0]?.path)}
								file={file}
								name={key}
								open={!folded.has(key)}
								room={room}
								whole={whole}
								onOpenChange={fold}
								onShowAll={showAll}
							/>
						);
					})}
				</div>
			</div>
		</section>
	);
}
