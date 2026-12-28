import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useLayoutEffect, useMemo, type MouseEvent, type ReactNode, type RefObject } from 'react';

import type { TurnChanges } from '../../../../../agent-conversation-policy';
import type { ConversationDisclosure } from '../../../../ConversationDisclosure';
import type { AskedChanges, ShownChanges } from '../../../../ShownChanges';
import { guessedLines, shownChanges } from '../../utils/shown-changes';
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
	/** Holds the files whose changes the person folded, and the changes they show all of. */
	readonly disclosure: ConversationDisclosure;
	/** What the turn changed, as far as it has gone. */
	readonly told: TurnChanges;
	/** The part that scrolls, which takes the keys. */
	readonly room: RefObject<HTMLDivElement | null>;
	readonly onClose: () => void;
	readonly onContextMenu: (event: MouseEvent<HTMLElement>) => void;
}

/** More lines of changes than a pane shows at once. */
const PANE_LINES = 100;

/** What the disclosure has a file of a turn's changes under. */
function fileKey(turn: string, path: string): string {
	return `changes:${turn}\n${path}`;
}

/** The files that may be in sight from the start where the pane opens at the place `asked`. */
function firstInSight(
	files: TurnChanges['files'],
	{ past, path }: AskedChanges,
): ReadonlySet<string> {
	const from = files.findIndex((file) => file.path === path);
	const first = new Set<string>();
	let lines = 0;
	for (const file of files.slice(Math.max(0, from))) {
		if (lines > PANE_LINES) break;
		first.add(file.path);
		// How many lines of the first are past the top is not known before they are drawn.
		if (past === 0 || first.size > 1) lines += guessedLines(shownChanges(file));
	}
	return first;
}

/**
 * What a turn changed, file under file in one place to read through: beside the conversation where
 * there is room, and otherwise over its list with the way back first, while the input box and what
 * the Agent asks stay in reach below. It opens at the file or the change asked for, or as another
 * view of the conversation left it, and follows a turn under way as it changes more. Each file's name
 * stays above its changes as they scroll by, and folds them; the title lists the files to go to.
 */
export function ChangesPane({
	asked,
	beside,
	changes,
	disclosure,
	onClose,
	onContextMenu,
	room,
	told,
}: ChangesPaneProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { path: at, serial, turn } = asked;
	/** Whether the person asked for the place, rather than left it so in another view. */
	const wanted = serial > 0;
	// Going to a file shows its changes.
	useLayoutEffect(() => {
		if (!wanted || at === null) return;
		const key = fileKey(turn, at);
		if (!disclosure.isOpen(key, true)) disclosure.set(turn, key, true);
	}, [at, disclosure, serial, turn, wanted]);
	const { files } = told;
	const first = useMemo(() => firstInSight(files, asked), [asked, files]);
	const place = useAskedPlace(room, asked, told, changes);
	const goTo = useMemoizedFn((path: string) => changes.showPane({ change: null, path, turn }));
	const fold = useMemoizedFn((key: string, open: boolean) => disclosure.set(turn, key, open));
	const showAll = useMemoizedFn((key: string, change: string, all: boolean) =>
		disclosure.setPart(turn, key, change, all),
	);
	const messages = agentConversationMessages;
	const title = intl.formatMessage(messages.changesTitle, { count: told.files.length });
	const closing = intl.formatMessage(beside ? messages.changesClose : messages.changesBack);
	return (
		<section
			aria-label={title}
			className={styles['root']}
			data-comes={wanted ? '' : undefined}
			onContextMenu={onContextMenu}
		>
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
					{files.map((file) => {
						const key = fileKey(turn, file.path);
						return (
							<ChangedFileSection
								key={key}
								atOnce={first.has(file.path)}
								file={file}
								name={key}
								open={disclosure.isOpen(key, true)}
								room={room}
								whole={disclosure.parts(key)}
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
