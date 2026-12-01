import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import { useLayoutEffect, useRef, type MouseEvent, type PointerEvent, type ReactNode } from 'react';

import type { FileTabSelection } from '../../../../../../../../../model';
import {
	useFileOverlayHostCommands,
	useFileOverlayHostPlatform,
} from '../../../../../../contexts/file-overlay-host-store';
import styles from './FileTab.module.css';
import { useAltOverFileTab } from './hooks/useAltOverFileTab';
import { useFileTabGitDecoration } from './hooks/useFileTabGitDecoration';

interface FileTabProps {
	readonly active: boolean;
	/** Its file is gone from disk, which strikes the label through, in the error color unless Git has one. */
	readonly deleted: boolean;
	/** The folders that tell the tab from another showing the same name; empty when none do. */
	readonly description: string;
	readonly domId: string;
	/** The name of the file whose icon the tab shows. */
	readonly fileName: string;
	/** The whole path of the file whose icon the tab shows. */
	readonly filePath: string;
	/** The path of the file the tab edits, which Git decorates; null for none. */
	readonly gitPath: string | null;
	/**
	 * VS Code's icon of a multi-diff, Git's output, a Markdown preview or a search editor, in place of
	 * the file's.
	 */
	readonly icon: 'diff-multiple' | 'output' | 'preview' | 'search' | null;
	readonly name: string;
	/** The content panel's element id, which the active tab controls. */
	readonly panelId: string;
	/**
	 * The file's whole path, both paths of a comparison, a multi-diff's repository's, or the name of a
	 * search editor or Git's output, for the tooltip.
	 */
	readonly path: string;
	readonly preview: boolean;
	/** It shows a version of a file that cannot be edited, which a lock marks. */
	readonly readonly: boolean;
	/** The tabs' menus and drags act on it with the others selected; the active one always is. */
	readonly selected: boolean;
	readonly sticky: boolean;
	readonly tabId: string;
	readonly unsaved: boolean;
	/** Called as the tab leaves the row while it holds the focus. */
	readonly onLeaveWithFocus: () => void;
	/** Called as a click on the tab ends, `alone` without a key that selects several. */
	readonly onRelease: (alone: boolean) => void;
}

/** What the tab's button does, by its glyph. */
type FileTabActionKind = 'close' | 'close-all' | 'pin';

const FILE_TAB_ACTION_LABELS = {
	close: fileOverlayMessages.close,
	'close-all': fileOverlayMessages.tabMenuCloseOthers,
	pin: fileOverlayMessages.unpin,
} as const;

/** Whether a press began on the tab's own button, which handles it instead of the tab. */
function pressedAction(target: EventTarget): boolean {
	return target instanceof Element && target.closest('[data-slot="file-tab-action"]') !== null;
}

/** What the keys held with the pointer make of the tabs selected, as VS Code's tabs read them. */
function pointerSelection(
	{ ctrlKey, metaKey, shiftKey }: MouseEvent,
	platform: KeyboardShortcutPlatform,
): FileTabSelection {
	if (shiftKey) return 'extend';
	return (platform === 'apple' ? metaKey : ctrlKey) ? 'toggle' : 'keep';
}

/**
 * One file tab, which behaves as VS Code's tabs do. A press shows it at once, except a Control-press
 * on a Mac, which asks for its menu, and a touch, which shows it on release so that a swipe can
 * scroll the row. With Control, or Command on a Mac, a press selects it with the tabs selected before
 * it or lets it go, and with Shift it selects the tabs from the last one so chosen. A press alone on a
 * selected tab keeps the others selected for a drag, and lets them go on release. A click gives the
 * active tab's content the keys, which a touch leaves where they are. A middle click closes it unless
 * it is sticky, and a double-click keeps a preview tab. Its button closes it, or unpins a sticky tab,
 * each with the tabs selected with it; while Alt is held with the pointer over the tab, the button
 * closes the others instead. The dot of unsaved edits stands in the button's place until the pointer
 * reaches the button. Its name and a letter after it take the color of its file's change in Git, as
 * the Explorer's row does, and a lock marks a version that cannot be edited. A file gone from disk
 * shows as VS Code decorates an orphaned file: struck through, in the error color unless Git has one.
 * The tooltip says each after the path.
 */
export function FileTab({
	active,
	deleted,
	description,
	domId,
	fileName,
	filePath,
	gitPath,
	icon,
	name,
	panelId,
	path,
	preview,
	readonly,
	selected,
	sticky,
	tabId,
	unsaved,
	onLeaveWithFocus,
	onRelease,
}: FileTabProps): ReactNode {
	const intl = useOrchbeeIntl();
	const commands = useFileOverlayHostCommands();
	const platform = useFileOverlayHostPlatform();
	const tabReference = useRef<HTMLDivElement>(null);
	const pointerType = useRef('mouse');
	const git = useFileTabGitDecoration(gitPath);
	const closesOthers = useAltOverFileTab(tabReference) && !sticky;
	useLayoutEffect(() => {
		const tab = tabReference.current;
		// A leaving tab is still in the document while its layout Effects clean up.
		return () => {
			if (tab !== null && tab.ownerDocument.activeElement === tab) onLeaveWithFocus();
		};
	}, [onLeaveWithFocus]);
	const onPointerDown = useMemoizedFn((event: PointerEvent<HTMLDivElement>) => {
		pointerType.current = event.pointerType;
		if (pressedAction(event.target)) return;
		// A middle press would start the browser's autoscroll; its click closes the tab instead.
		if (event.button === 1) event.preventDefault();
		if (event.button !== 0 || event.pointerType === 'touch') return;
		if (platform === 'apple' && event.ctrlKey) return;
		commands.selectTab(tabId, 'pointer', pointerSelection(event, platform));
	});
	const onClick = useMemoizedFn((event: MouseEvent<HTMLDivElement>) => {
		if (pressedAction(event.target)) return;
		if (pointerType.current === 'touch') commands.selectTab(tabId, 'pointer');
		else if (platform !== 'apple' || !event.ctrlKey) {
			onRelease(pointerSelection(event, platform) === 'keep');
		}
	});
	// VS Code keeps a sticky tab from a middle click by default.
	const onAuxClick = useMemoizedFn((event: MouseEvent<HTMLDivElement>) => {
		if (event.button === 1 && !sticky) commands.closeTabWithSelected(tabId, 'pointer');
	});
	const onDoubleClick = useMemoizedFn((event: MouseEvent<HTMLDivElement>) => {
		if (preview && !pressedAction(event.target)) commands.keepTab(tabId, 'pointer');
	});
	const onAction = useMemoizedFn(() => {
		if (sticky) commands.unpinTab(tabId, 'button');
		else if (closesOthers) commands.closeOtherTabs(tabId, 'button');
		else commands.closeTabWithSelected(tabId, 'button');
	});
	const label = description === '' ? name : `${name} ${description}`;
	let accessibleName = label;
	// VS Code names a tab's state after its name; a preview tab is never sticky.
	if (preview) {
		accessibleName = intl.formatMessage(fileOverlayMessages.previewTabName, { name: label });
	} else if (sticky) {
		accessibleName = intl.formatMessage(fileOverlayMessages.pinnedTabName, { name: label });
	}
	let action: FileTabActionKind = 'close';
	if (sticky) action = 'pin';
	else if (closesOthers) action = 'close-all';
	const notes = new Set<string>();
	if (git !== null && git.tooltip !== '') notes.add(git.tooltip);
	if (deleted) notes.add(intl.formatMessage(fileOverlayMessages.deletedTab));
	if (readonly) notes.add(intl.formatMessage(fileOverlayMessages.readonlyTab));
	const title = preview ? intl.formatMessage(fileOverlayMessages.previewTabPath, { path }) : path;
	return (
		// It stands over the content below the tab, so it gives way to the pointer as VS Code's hover
		// does: a press there reaches the content, not the tooltip.
		<Tooltip disableHoverablePopup>
			{/* The tab's id goes to the trigger, which Base UI tracks by its id: given only to the element it
			    renders, the id would replace the trigger's own and the tooltip would never open. */}
			<TooltipTrigger
				id={domId}
				render={
					<div
						aria-controls={active ? panelId : undefined}
						aria-label={accessibleName}
						aria-selected={selected}
						className={styles['tab']}
						data-active={active ? '' : undefined}
						data-deleted={deleted ? '' : undefined}
						data-git-color={git?.color}
						data-preview={preview ? '' : undefined}
						data-selected={selected ? '' : undefined}
						data-slot='file-tab'
						data-sticky={sticky ? '' : undefined}
						data-unsaved={unsaved ? '' : undefined}
						ref={tabReference}
						role='tab'
						tabIndex={active ? 0 : -1}
						onAuxClick={onAuxClick}
						onClick={onClick}
						onDoubleClick={onDoubleClick}
						onPointerDown={onPointerDown}
					/>
				}
			>
				<span className={styles['icon']}>
					{icon === null ? (
						<FileIcon name={fileName} path={filePath} />
					) : (
						<ProductIcon name={icon} />
					)}
				</span>
				<span className={styles['label']}>
					<span>{name}</span>
					{description === '' ? null : <span className={styles['description']}>{description}</span>}
				</span>
				{git === null || git.letter === '' ? null : (
					<span className={styles['mark']}>{git.letter}</span>
				)}
				{readonly ? (
					<span className={styles['mark']}>
						<ProductIcon name='lock-small' />
					</span>
				) : null}
				<FileTabAction
					kind={action}
					label={intl.formatMessage(FILE_TAB_ACTION_LABELS[action])}
					unsaved={unsaved}
					onPress={onAction}
				/>
			</TooltipTrigger>
			<TooltipContent align='start' className={styles['path']} side='bottom'>
				{[title, ...notes].join(' • ')}
			</TooltipContent>
		</Tooltip>
	);
}

interface FileTabActionProps {
	readonly kind: FileTabActionKind;
	readonly label: string;
	readonly unsaved: boolean;
	readonly onPress: () => void;
}

/**
 * The tab's close button, its unpin button while it is sticky, or Close Others while Alt is held. It
 * never takes the focus, as the Tab Strip's close button does not, so a press leaves the keys where
 * they were.
 */
function FileTabAction({ kind, label, unsaved, onPress }: FileTabActionProps): ReactNode {
	return (
		<button
			aria-label={label}
			className={styles['action']}
			data-slot='file-tab-action'
			tabIndex={-1}
			type='button'
			onClick={onPress}
			onPointerDown={(event) => event.preventDefault()}
		>
			{unsaved ? (
				<>
					<span className={styles['restGlyph']}>
						<ProductIcon name={kind === 'pin' ? 'pin-unsaved' : 'unsaved'} />
					</span>
					<span className={styles['hoverGlyph']}>
						<ProductIcon name={kind} />
					</span>
				</>
			) : (
				<ProductIcon name={kind} />
			)}
		</button>
	);
}
