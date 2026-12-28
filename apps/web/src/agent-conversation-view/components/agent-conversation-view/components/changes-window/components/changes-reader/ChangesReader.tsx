import { useMemoizedFn } from '@orchbee/foundation/react';
import { agentConversationMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	useLayoutEffect,
	useMemo,
	useRef,
	type KeyboardEvent,
	type ReactNode,
	type RefObject,
} from 'react';

import type { ChangedFile, TurnChanges } from '../../../../../../../agent-conversation-policy';
import { conversationShortcutAction } from '../../../../../../agent-conversation-shortcuts';
import type { ConversationDisclosure } from '../../../../../../ConversationDisclosure';
import type { AskedChanges, ChangesWindowPlace } from '../../../../../../ShownChanges';
import { useConversationView } from '../../../../contexts/conversation-view-context';
import { useFileMenu } from '../../../../hooks/useFileMenu';
import { useSelectionBar } from '../../../../hooks/useSelectionBar';
import { useTabbedMark } from '../../../../hooks/useTabbedMark';
import { changedPassages } from '../../../../utils/changedPassages';
import { guessedLines, pathNow, shownChanges } from '../../../../utils/shown-changes';
import { CardAction } from '../../../card-action/CardAction';
import { ChangedFileLine } from '../../../changed-file-line/ChangedFileLine';
import type { MessageQuotes } from '../../../conversation-dock/types/dock-parts';
import { FileMenu } from '../../../file-menu/FileMenu';
import { LineCounts } from '../../../line-counts/LineCounts';
import { SelectionBar } from '../../../selection-bar/SelectionBar';
import { useAskedPlace } from '../../hooks/useAskedPlace';
import { useContentHeight } from '../../hooks/useContentHeight';
import { ChangedFileSection } from '../changed-file-section/ChangedFileSection';
import { ChangedFilesMenu } from '../changed-files-menu/ChangedFilesMenu';
import styles from './ChangesReader.module.css';

interface ChangesReaderProps {
	readonly disclosure: ConversationDisclosure;
	readonly opened: ChangesWindowPlace;
	readonly quotes: MessageQuotes;
	/** The part that scrolls, which takes the keys. */
	readonly room: RefObject<HTMLDivElement | null>;
	readonly told: TurnChanges;
	readonly onClose: () => void;
	/** Closes the window for something else, which `run` does once it has. */
	readonly onGoOn: (run: () => void) => void;
}

/** More lines of changes than the window shows at once. */
const LINES_IN_SIGHT = 100;

/** What the disclosure has a file of a turn's changes under. */
function fileKey(turn: string, path: string): string {
	return `changes:${turn}\n${path}`;
}

/**
 * The files that may be in sight from the start at the place `asked`: from its file on, and where those
 * are short, the ones before it too, so that a few short files are all drawn at once.
 */
function firstInSight(files: TurnChanges['files'], { path }: AskedChanges): ReadonlySet<string> {
	const from = Math.max(
		0,
		files.findIndex((file) => file.path === path),
	);
	const first = new Set<string>();
	let lines = 0;
	for (const file of [...files.slice(from), ...files.slice(0, from).reverse()]) {
		if (lines > LINES_IN_SIGHT) break;
		first.add(file.path);
		lines += guessedLines(shownChanges(file));
	}
	return first;
}

/**
 * What the window of a turn's changes holds: file under file in one place to read through, from the
 * file or the change it was opened for, following a turn under way as it changes more. Each file's
 * name stays above its changes as they scroll by, and folds them; the title lists the files to go to,
 * and the shortcuts that go from message to message in the conversation go from file to file here.
 * The one file of a turn that changed no other has its name in the head instead.
 */
export function ChangesReader({
	disclosure,
	onClose,
	onGoOn,
	opened,
	quotes,
	room,
	told,
}: ChangesReaderProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { ports, touch, workspace } = useConversationView();
	const { turn } = opened;
	const { files } = told;
	const { asked, content, goTo, moved, step } = useAskedPlace(room, opened, told);
	const height = useContentHeight(content);
	const { path: at } = asked;
	// Going to a file shows its changes.
	useLayoutEffect(() => {
		if (at === null) return;
		const key = fileKey(turn, at);
		if (!disclosure.isOpen(key, true)) disclosure.set(turn, key, true);
	}, [asked, at, disclosure, turn]);
	const first = useMemo(() => firstInSight(files, asked), [asked, files]);
	const fold = useMemoizedFn((key: string, open: boolean) => disclosure.set(turn, key, open));
	const showAll = useMemoizedFn((key: string, change: string, all: boolean) =>
		disclosure.setPart(turn, key, change, all),
	);
	const openFile = useMemoizedFn((file: ChangedFile) =>
		onGoOn(() => ports.openFile(pathNow(file), changedPassages(shownChanges(file)))),
	);
	const fileMenu = useFileMenu(touch, ports.copyPath);
	const { revealFile } = ports;
	const menuPorts = useMemo(
		() => ({
			openFile: (path: string) => onGoOn(() => ports.openFile(path)),
			revealFile:
				revealFile === undefined ? undefined : (path: string) => onGoOn(() => revealFile(path)),
		}),
		[onGoOn, ports, revealFile],
	);
	const frame = useRef<HTMLDivElement>(null);
	const addQuote = useMemoizedFn((text: string) => onGoOn(() => quotes.addQuote(text)));
	const selectionBar = useSelectionBar({
		frame,
		quotes: { addQuote, takesQuotes: quotes.takesQuotes },
	});
	const tabbed = useTabbedMark();
	const onKeyDown = useMemoizedFn((event: KeyboardEvent<HTMLElement>) => {
		const action = conversationShortcutAction(event.nativeEvent, ports.shortcutPlatform, false);
		if (action !== 'next-message' && action !== 'previous-message') return;
		event.preventDefault();
		step(action === 'next-message' ? 'next' : 'previous');
	});
	const messages = agentConversationMessages;
	const [only] = files.length === 1 ? files : [];
	return (
		<div
			ref={frame}
			className={styles['root']}
			data-touch={touch ? '' : undefined}
			style={
				{
					'--ob-comp-agent-conversation-changes-height': `${String(height)}px`,
				} satisfies React.CSSProperties
			}
			onBlur={tabbed.onBlur}
			onContextMenu={fileMenu.ask}
			onFocus={tabbed.onFocus}
			onKeyDown={onKeyDown}
		>
			<header className={styles['header']}>
				{only === undefined ? (
					<>
						<ChangedFilesMenu
							files={files}
							room={room}
							title={intl.formatMessage(messages.changesTitle, { count: files.length })}
							onChoose={goTo}
						/>
						<span className={styles['counts']}>
							<LineCounts added={told.added} removed={told.removed} />
						</span>
					</>
				) : (
					<ChangedFileLine
						added={only.added}
						created={only.created}
						deleted={only.deleted}
						movedTo={only.movedTo}
						opens={null}
						path={only.path}
						place={only.place}
						removed={only.removed}
					/>
				)}
				{only === undefined || only.deleted ? null : (
					<CardAction
						icon='go-to-file'
						label={intl.formatMessage(messages.changesOpenFile)}
						onPress={() => openFile(only)}
					/>
				)}
				<CardAction
					icon='close'
					label={intl.formatMessage(messages.changesClose)}
					onPress={onClose}
				/>
			</header>
			<div
				ref={room}
				className={styles['room']}
				tabIndex={0}
				onKeyDown={moved}
				onPointerDown={moved}
				onTouchMove={moved}
				onWheel={moved}
			>
				<div ref={content}>
					{told.base === null ? null : <p className={styles['base']}>{told.base}</p>}
					{files.map((file) => {
						const key = fileKey(turn, file.path);
						return (
							<ChangedFileSection
								key={key}
								atOnce={first.has(file.path)}
								file={file}
								name={key}
								named={only === undefined}
								open={only !== undefined || disclosure.isOpen(key, true)}
								room={room}
								whole={disclosure.parts(key)}
								onOpenChange={fold}
								onOpenFile={openFile}
								onShowAll={showAll}
							/>
						);
					})}
				</div>
			</div>
			<FileMenu ports={menuPorts} request={fileMenu.request} onClose={fileMenu.close} />
			{selectionBar.stands ? (
				<SelectionBar
					add={selectionBar.add}
					frame={frame}
					workspace={workspace}
					onEnd={selectionBar.end}
				/>
			) : null}
		</div>
	);
}
