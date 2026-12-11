import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import type { KeyboardShortcutPlatform } from '@orchbee/keyboard-shortcuts';
import { ProductIcon } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import {
	useLayoutEffect,
	useRef,
	useState,
	type FocusEvent,
	type KeyboardEvent,
	type PointerEvent,
	type ReactNode,
} from 'react';

import { FILE_DRAG } from '../../../../../../../../../../file-drag';
import { startPointerDrag } from '../../../../../../../../../../pointer-drag';
import { isVirtualTreeHover } from '../../../../../../../../../../virtual-tree';
import {
	useWorkbenchKeyboardScope,
	type WorkbenchKeyboardScope,
} from '../../../../../../../../../../workbench-keyboard-scopes';
import type { FileBreadcrumb } from '../../../../../../../../../model';
import type { FileOverlayPlace } from '../../../../../../../../file-overlay-contract';
import {
	useFileOverlayHostBreadcrumbs,
	useFileOverlayHostBreadcrumbsRequest,
	useFileOverlayHostFocusRequest,
	useFileOverlayHostPlatform,
	useFileOverlayHostWorkspaceId,
} from '../../../../../../contexts/file-overlay-host-store';
import { useFileOverlayRowWheel } from '../../../../hooks/useFileOverlayRowWheel';
import { breadcrumbsFolderBox, type BreadcrumbsFolderBox } from '../../utils/breadcrumbsFolderBox';
import {
	BREADCRUMBS_CHORDS,
	breadcrumbsKey,
	type BreadcrumbsKey,
} from '../../utils/breadcrumbs-key';
import { BreadcrumbsFolder } from '../breadcrumbs-folder/BreadcrumbsFolder';
import styles from './BreadcrumbsRow.module.css';

const KEYBOARD_SCOPES: Readonly<Record<KeyboardShortcutPlatform, WorkbenchKeyboardScope>> = {
	apple: { kind: 'widget', widget: 'breadcrumbs', yields: BREADCRUMBS_CHORDS.apple },
	standard: { kind: 'widget', widget: 'breadcrumbs', yields: BREADCRUMBS_CHORDS.standard },
};

/** The breadcrumb whose folder shows, and where. */
interface OpenFolder {
	readonly box: BreadcrumbsFolderBox;
	readonly index: number;
}

interface BreadcrumbsRowProps {
	/** Outermost first; empty until the Workspace's root is known. */
	readonly breadcrumbs: readonly FileBreadcrumb[];
	/** The file the last breadcrumb opens; null where the tab shows it already. */
	readonly file: string | null;
	readonly place: FileOverlayPlace | null;
	/** The terminal, by its Presentation, whose files the tab shows; null for the Workspace's own. */
	readonly terminal: string | null;
}

function itemsOf(row: HTMLElement): readonly HTMLElement[] {
	return [...row.querySelectorAll<HTMLElement>(':scope > [role="listitem"]')];
}

/**
 * The row of breadcrumbs, which keys and the pointer move through as through VS Code's: the arrows go
 * from one to the next, Enter, Down or a press opens the folder that holds it, where a file can be
 * picked, and a second press closes it. Space on a folder goes on to the next one's, and on the file
 * gives it the keys; Escape or a press on the free end gives them back to the content. The row scrolls
 * sideways while it does not fit, the file always in view as it opens. A breadcrumb drags as its file
 * or folder does.
 */
export function BreadcrumbsRow({
	breadcrumbs,
	file,
	place,
	terminal,
}: BreadcrumbsRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { openFile } = useFileOverlayHostBreadcrumbs();
	const request = useFileOverlayHostBreadcrumbsRequest();
	const { ask } = useFileOverlayHostFocusRequest();
	const platform = useFileOverlayHostPlatform();
	const workspaceId = useFileOverlayHostWorkspaceId();
	const rootReference = useRef<HTMLDivElement>(null);
	const rowReference = useRef<HTMLDivElement>(null);
	const [folder, setFolder] = useState<OpenFolder | null>(null);
	useWorkbenchKeyboardScope(rootReference, KEYBOARD_SCOPES[platform]);
	useFileOverlayRowWheel(rowReference);
	useLayoutEffect(() => {
		const row = rowReference.current;
		if (row === null) return;
		const last = itemsOf(row).at(-1);
		if (last !== undefined) row.scrollLeft = last.offsetLeft;
	}, [breadcrumbs]);
	const close = useMemoizedFn(() => setFolder(null));
	const focusItem = useMemoizedFn((index: number): HTMLElement | null => {
		const row = rowReference.current;
		const item = row === null ? undefined : itemsOf(row)[index];
		if (row === null || item === undefined) return null;
		item.focus({ preventScroll: true });
		const { offsetLeft } = item;
		const { clientWidth, scrollLeft } = row;
		if (offsetLeft < scrollLeft || offsetLeft > scrollLeft + clientWidth) {
			row.scrollLeft = offsetLeft;
		}
		return item;
	});
	const openFolder = useMemoizedFn((index: number, pressedAt: number | null) => {
		const item = focusItem(index);
		const ownerWindow = item?.ownerDocument.defaultView ?? null;
		if (item === null || ownerWindow === null) return;
		const box = breadcrumbsFolderBox(item.getBoundingClientRect(), ownerWindow, pressedAt);
		setFolder({ box, index });
	});
	useLayoutEffect(() => {
		const last = breadcrumbs.length - 1;
		const asked = request.take();
		if (asked === null || last < 0) return;
		if (asked.select) openFolder(last, null);
		else focusItem(last);
	}, [breadcrumbs, focusItem, openFolder, request]);
	const press = useMemoizedFn((index: number, pressedAt: number) => {
		if (folder?.index !== index) {
			openFolder(index, pressedAt);
			return;
		}
		close();
		rowReference.current?.focus({ preventScroll: true });
	});
	const pick = useMemoizedFn((path: string, preview: boolean) => {
		close();
		openFile(path, { preview });
	});
	const act = useMemoizedFn((key: BreadcrumbsKey) => {
		const row = rowReference.current;
		if (row === null) return;
		if (key === 'clear') {
			close();
			ask();
			return;
		}
		const focused =
			folder?.index ?? itemsOf(row).findIndex((item) => item === row.ownerDocument.activeElement);
		if (key === 'next' || key === 'previous') {
			const index = key === 'next' ? focused + 1 : focused - 1;
			if (index < 0 || index >= breadcrumbs.length) return;
			if (folder === null) focusItem(index);
			else openFolder(index, null);
			return;
		}
		if (focused < 0) return;
		if (key === 'select') openFolder(focused, null);
		else if (focused < breadcrumbs.length - 1) openFolder(focused + 1, null);
		else if (file === null) act('clear');
		else pick(file, true);
	});
	const onKeyDown = useMemoizedFn((event: KeyboardEvent<HTMLDivElement>) => {
		const key = breadcrumbsKey(event.nativeEvent, platform, 'row');
		if (key === null) return;
		event.preventDefault();
		event.stopPropagation();
		act(key);
	});
	const onBlur = useMemoizedFn(({ currentTarget, relatedTarget }: FocusEvent<HTMLDivElement>) => {
		// A row's hover gives the folder the keys back as it goes.
		if (!currentTarget.contains(relatedTarget) && !isVirtualTreeHover(relatedTarget)) close();
	});
	const onRowPointerDown = useMemoizedFn((event: PointerEvent<HTMLDivElement>) => {
		if (event.button !== 0 || event.target !== event.currentTarget) return;
		// The content keeps the keys, or takes them.
		event.preventDefault();
		act('clear');
	});
	const startDrag = useMemoizedFn(
		(event: PointerEvent<HTMLDivElement>, { directory, name, path }: FileBreadcrumb) => {
			if (place === null || event.pointerType === 'touch') return;
			// A Control-press on a Mac is no press.
			if (platform === 'apple' && event.ctrlKey) return;
			startPointerDrag(event.nativeEvent, event.currentTarget, () => {
				close();
				const files = directory || file === null ? [] : [{ path }];
				const carried = { files, paths: [path], rules: place.rules, terminal, workspaceId };
				return FILE_DRAG.carry(carried, name);
			});
		},
	);
	const opened = folder === null ? undefined : breadcrumbs[folder.index];
	return (
		<div
			className={styles['root']}
			data-slot='file-breadcrumbs'
			ref={rootReference}
			onBlur={onBlur}
		>
			<div
				aria-label={intl.formatMessage(fileOverlayMessages.breadcrumbs)}
				className={styles['row']}
				ref={rowReference}
				role='list'
				tabIndex={breadcrumbs.length === 0 ? -1 : 0}
				onKeyDown={onKeyDown}
				onPointerDown={onRowPointerDown}
			>
				{breadcrumbs.map((breadcrumb, index) => (
					<div
						className={styles['item']}
						data-opened={folder?.index === index ? '' : undefined}
						key={breadcrumb.path}
						role='listitem'
						tabIndex={-1}
						title={breadcrumb.path}
						onClick={(event) => press(index, event.clientX)}
						onPointerDown={(event) => startDrag(event, breadcrumb)}
					>
						{breadcrumb.directory ? null : (
							<FileIcon name={breadcrumb.name} path={breadcrumb.path} />
						)}
						<span className={styles['label']}>{breadcrumb.name}</span>
						{index === breadcrumbs.length - 1 ? null : (
							<span className={styles['separator']}>
								<ProductIcon name='chevron-right' />
							</span>
						)}
					</div>
				))}
			</div>
			{folder === null || opened === undefined || place === null ? null : (
				<BreadcrumbsFolder
					box={folder.box}
					breadcrumb={opened}
					key={folder.index}
					place={place}
					onClose={close}
					onKey={act}
					onPick={pick}
				/>
			)}
		</div>
	);
}
