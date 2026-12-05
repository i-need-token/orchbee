import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type { WorkbenchQuickPickListPort } from '../../model/workbench-quick-pick-list-port';
import type { WorkbenchQuickPickRow } from '../../model/workbench-quick-pick-row';
import type { WorkbenchQuickPickViewport } from '../../model/WorkbenchQuickPickViewport';
import { QuickPickRow } from './components/quick-pick-row/QuickPickRow';
import { useQuickPickView } from './hooks/useQuickPickView';
import styles from './QuickPickList.module.css';

interface QuickPickListProps {
	readonly activeId: string | null;
	/** Whether rows are still coming, which the list says while it holds none yet. */
	readonly busy: boolean;
	readonly busyLabel: string;
	/** The items a pick of several has checked; null for a list of one choice. */
	readonly checked: readonly string[] | null;
	/** What the list says while it holds no row. */
	readonly empty: string;
	/** Keeps the list as tall as it may be whatever it holds, so the box never changes height. */
	readonly fixedHeight: boolean;
	/**
	 * Whether the item under a moving pointer becomes active. A pick whose active item puts text in
	 * its field, as Save As's picker does, keeps its active item where the keys put it.
	 */
	readonly followsPointer: boolean;
	/** The list's identity, which its items' extend. */
	readonly id: string;
	readonly label: string;
	readonly port: WorkbenchQuickPickListPort;
	readonly rows: readonly WorkbenchQuickPickRow[];
	readonly viewport: WorkbenchQuickPickViewport;
}

/** Where the pointer last was over the list, in client coordinates. */
interface PointerPlace {
	readonly x: number;
	readonly y: number;
}

/**
 * The rows of a search or pick box, of which only those in sight, near it and the active one are
 * drawn. The item under a moving pointer becomes active; a pointer at rest, as the list opens, scrolls
 * or changes under it, leaves the active item where it is, and a disabled item never takes it.
 */
export function QuickPickList({
	activeId,
	busy,
	busyLabel,
	checked,
	empty,
	fixedHeight,
	followsPointer,
	id,
	label,
	port,
	rows,
	viewport,
}: QuickPickListProps): React.ReactNode {
	const listReference = React.useRef<HTMLDivElement>(null);
	const { drawn, height, itemCount } = useQuickPickView(listReference, viewport, rows, activeId);
	// What the list says in place of its rows; null while it holds one.
	const said = busy ? busyLabel : empty;
	const message = rows.length > 0 ? null : said;
	const pointer = React.useRef<PointerPlace | null>(null);
	const onPointerMove = useMemoizedFn((event: React.PointerEvent<HTMLDivElement>): void => {
		if (event.pointerType === 'touch') return;
		const { clientX: x, clientY: y } = event;
		const last = pointer.current;
		pointer.current = { x, y };
		if (!followsPointer || last === null || (last.x === x && last.y === y)) return;
		const { target } = event;
		const itemId =
			target instanceof Element
				? target.closest<HTMLElement>('[data-item-id]:not([data-disabled])')?.dataset['itemId']
				: undefined;
		if (itemId === undefined || itemId === activeId) return;
		viewport.point(itemId);
		port.activate(itemId);
	});
	return (
		<div
			aria-busy={busy || undefined}
			aria-label={label}
			aria-multiselectable={checked === null ? undefined : true}
			className={styles['root']}
			data-fixed-height={fixedHeight ? '' : undefined}
			data-follows-pointer={followsPointer}
			// With no row and nothing to say, as Quick Open before any file was opened, the field
			// stands alone, as VS Code's does, rather than above a blank block.
			hidden={message === '' && !fixedHeight}
			id={id}
			ref={listReference}
			role='listbox'
			onPointerMove={onPointerMove}
		>
			{message === null ? (
				<div
					className={styles['content']}
					role='presentation'
					style={{ '--ob-comp-workbench-quick-pick-content-height': `${height}px` }}
				>
					{drawn.map(({ index, position, row, top }) => (
						<QuickPickRow
							active={row.kind === 'item' && row.id === activeId}
							checked={checked === null || row.kind !== 'item' ? null : checked.includes(row.id)}
							index={index}
							itemCount={itemCount}
							key={row.kind === 'separator' ? `separator-${String(index)}` : row.id}
							listId={id}
							port={port}
							position={position}
							row={row}
							top={top}
						/>
					))}
				</div>
			) : (
				<ListMessage message={message} />
			)}
		</div>
	);
}

function ListMessage({ message }: { readonly message: string }): React.ReactNode {
	return message === '' ? null : <div className={styles['message']}>{message}</div>;
}
