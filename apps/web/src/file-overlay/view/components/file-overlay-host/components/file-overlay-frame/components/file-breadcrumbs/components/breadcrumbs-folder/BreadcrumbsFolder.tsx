import { useMemoizedFn } from '@orchbee/foundation/react';
import { fileOverlayMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	useEffect,
	useLayoutEffect,
	useRef,
	useSyncExternalStore,
	type CSSProperties,
	type KeyboardEvent,
	type MouseEvent,
	type ReactNode,
} from 'react';

import {
	isVirtualTreeHover,
	VIRTUAL_TREE_ROW_HEIGHT,
	VirtualTree,
	type VirtualTreeOpenEvent,
	type VirtualTreeRowState,
} from '../../../../../../../../../../virtual-tree';
import type { FileBreadcrumb } from '../../../../../../../../../model';
import type { FileOverlayPlace } from '../../../../../../../../file-overlay-contract';
import {
	useFileOverlayHostFocusRequest,
	useFileOverlayHostPlatform,
} from '../../../../../../contexts/file-overlay-host-store';
import type { BreadcrumbsFolderBox } from '../../utils/breadcrumbsFolderBox';
import { breadcrumbsKey, type BreadcrumbsKey } from '../../utils/breadcrumbs-key';
import { BreadcrumbsFolderRow } from '../breadcrumbs-folder-row/BreadcrumbsFolderRow';
import { useBreadcrumbsFolder } from './hooks/useBreadcrumbsFolder';
import type {
	BreadcrumbsFolderItem,
	BreadcrumbsFolderTreeRow,
} from './model/BreadcrumbsFolderTree';
import styles from './BreadcrumbsFolder.module.css';

const subscribeToNothing = (): (() => void) => () => undefined;

function navigationLabel({ element }: BreadcrumbsFolderTreeRow): string {
	return element.name;
}

function isFile({ element }: BreadcrumbsFolderTreeRow): boolean {
	return !element.directory;
}

function renderRow({ element }: BreadcrumbsFolderTreeRow, state: VirtualTreeRowState): ReactNode {
	return <BreadcrumbsFolderRow item={element} state={state} />;
}

interface BreadcrumbsFolderProps {
	readonly box: BreadcrumbsFolderBox;
	readonly breadcrumb: FileBreadcrumb;
	readonly place: FileOverlayPlace;
	readonly onClose: () => void;
	/** Takes a key of breadcrumbs that is not the list's own. */
	readonly onKey: (key: Exclude<BreadcrumbsKey, 'reveal' | 'select'>) => void;
	/** Opens a file picked in the folder. */
	readonly onPick: (path: string, preview: boolean) => void;
}

/**
 * The folder a breadcrumb is in, as VS Code's breadcrumb picker shows it: a tree under the breadcrumb
 * with the breadcrumb's own entry focused, which typing and the find move through, and whose folders
 * expand in place. A file opens as the Explorer opens it and closes the folder. A press anywhere else
 * or a change of the window's size or zoom closes it too, and gives the content the keys unless they
 * moved elsewhere.
 */
export function BreadcrumbsFolder({
	box,
	breadcrumb,
	place,
	onClose,
	onKey,
	onPick,
}: BreadcrumbsFolderProps): ReactNode {
	const intl = useOrchbeeIntl();
	const platform = useFileOverlayHostPlatform();
	const { ask } = useFileOverlayHostFocusRequest();
	const rootReference = useRef<HTMLDivElement>(null);
	const treeReference = useRef<HTMLDivElement>(null);
	const folder = useBreadcrumbsFolder(breadcrumb, place);
	const tree = folder.kind === 'read' ? folder.tree : null;
	const rowCount = useSyncExternalStore(
		tree === null ? subscribeToNothing : tree.subscribe,
		() => tree?.tree.rowCount ?? 0,
	);
	useLayoutEffect(() => {
		const root = rootReference.current;
		// The folder is still in the document while its layout Effects clean up.
		return () => {
			if (root !== null && root.contains(root.ownerDocument.activeElement)) ask();
		};
	}, [ask]);
	useEffect(() => {
		if (tree === null) return;
		// A press opens it too, and the breadcrumb's own entry still shows as the focused one.
		treeReference.current?.focus({ focusVisible: true, preventScroll: true });
		tree.reveal();
	}, [tree]);
	const close = useMemoizedFn(() => onClose());
	useEffect(() => {
		const breadcrumbs = rootReference.current?.parentElement ?? null;
		const ownerWindow = breadcrumbs?.ownerDocument.defaultView ?? null;
		if (breadcrumbs === null || ownerWindow === null) return undefined;
		const onPointerDown = (event: PointerEvent): void => {
			if (event.target instanceof Node && breadcrumbs.contains(event.target)) return;
			close();
		};
		ownerWindow.addEventListener('pointerdown', onPointerDown, true);
		ownerWindow.addEventListener('resize', close);
		return () => {
			ownerWindow.removeEventListener('pointerdown', onPointerDown, true);
			ownerWindow.removeEventListener('resize', close);
		};
	}, [close]);
	const pick = useMemoizedFn((item: BreadcrumbsFolderItem, pinned: boolean) => {
		if (!item.directory) onPick(item.path, !pinned);
	});
	const open = useMemoizedFn(
		({ pinned, row }: VirtualTreeOpenEvent<string, BreadcrumbsFolderItem>) =>
			pick(row.element, pinned),
	);
	const onKeyDown = useMemoizedFn((event: KeyboardEvent<HTMLDivElement>) => {
		// A row's hover has keys of its own.
		if (isVirtualTreeHover(event.target)) return;
		const field = event.target !== treeReference.current;
		const key = breadcrumbsKey(event.nativeEvent, platform, field ? 'field' : 'folder');
		if (key === null || key === 'select') return;
		event.preventDefault();
		event.stopPropagation();
		if (key !== 'reveal') {
			onKey(key);
			return;
		}
		const index =
			tree === null || tree.tree.focus === null ? -1 : tree.tree.indexOf(tree.tree.focus);
		if (tree !== null && index >= 0) pick(tree.tree.rowAt(index).element, true);
	});
	// A press on the room around the rows leaves the tree the keys.
	const onMouseDown = useMemoizedFn((event: MouseEvent<HTMLDivElement>) => {
		if (event.target === event.currentTarget) event.preventDefault();
	});
	return (
		<div
			className={styles['root']}
			data-slot='file-breadcrumbs-folder'
			data-state={folder.kind}
			ref={rootReference}
			style={
				{
					'--ob-comp-file-overlay-breadcrumbs-folder-arrow-inline-start': `${box.arrow}px`,
					'--ob-comp-file-overlay-breadcrumbs-folder-block-start': `${box.top}px`,
					'--ob-comp-file-overlay-breadcrumbs-folder-inline-size': `${box.width}px`,
					'--ob-comp-file-overlay-breadcrumbs-folder-inline-start': `${box.left}px`,
					'--ob-comp-file-overlay-breadcrumbs-folder-most-rows': `${box.mostRows}px`,
					'--ob-comp-file-overlay-breadcrumbs-folder-rows': `${rowCount * VIRTUAL_TREE_ROW_HEIGHT}px`,
				} satisfies CSSProperties
			}
			onKeyDownCapture={onKeyDown}
		>
			<div className={styles['surface']} onMouseDown={onMouseDown}>
				{folder.kind === 'failed' ? (
					<p className={styles['message']} role='alert'>
						{intl.formatMessage(fileOverlayMessages.breadcrumbsListFailed, {
							name: breadcrumb.name,
						})}
					</p>
				) : null}
				{tree === null ? null : (
					<div className={styles['rows']}>
						<VirtualTree
							alignIconWithTwistie={isFile}
							keyboardNavigationLabel={navigationLabel}
							keyboardScope={{ widget: 'breadcrumbs-folder' }}
							label={intl.formatMessage(fileOverlayMessages.breadcrumbs)}
							model={tree.tree}
							multipleSelection={false}
							platform={platform}
							renderRow={renderRow}
							rowHeight={VIRTUAL_TREE_ROW_HEIGHT}
							surface='popup'
							treeReference={treeReference}
							onOpen={open}
						/>
					</div>
				)}
			</div>
		</div>
	);
}
