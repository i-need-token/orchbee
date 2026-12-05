import { useMemoizedFn } from '@orchbee/foundation/react';
import * as React from 'react';

import type {
	WorkbenchQuickInputSession,
	WorkbenchQuickInputSessions,
} from '../../../../model/WorkbenchQuickInputSessions';
import type { WorkbenchQuickPickViewport } from '../../../../model/WorkbenchQuickPickViewport';
import { QuickPickRow } from './components/quick-pick-row/QuickPickRow';
import { useQuickPickView } from './hooks/useQuickPickView';
import styles from './QuickPickList.module.css';

interface QuickPickListProps {
	/** What the list says while it holds no item yet and its rows are still coming. */
	readonly busyLabel: string;
	/** What the list says while it holds no item. */
	readonly empty: string;
	/** The list's identity, which its items' extend. */
	readonly id: string;
	readonly label: string;
	readonly session: Extract<WorkbenchQuickInputSession, { readonly kind: 'pick' }>;
	readonly sessions: WorkbenchQuickInputSessions;
	readonly viewport: WorkbenchQuickPickViewport;
}

/** Where the pointer last was over the list, in client coordinates. */
interface PointerPlace {
	readonly x: number;
	readonly y: number;
}

/**
 * A pick's rows, of which only those in sight, near it and the active one are drawn. The item under a
 * moving pointer becomes active; a pointer at rest, as the list opens, scrolls or changes under it,
 * leaves the active item where it is.
 */
export function QuickPickList({
	busyLabel,
	empty,
	id,
	label,
	session,
	sessions,
	viewport,
}: QuickPickListProps): React.ReactNode {
	const { activeId, checked, followsPointer, frame, rows } = session;
	const listReference = React.useRef<HTMLDivElement>(null);
	const { drawn, height, itemCount } = useQuickPickView(listReference, viewport, rows, activeId);
	const busy = frame.busy === true;
	// What the list says in place of its rows; null while it holds an item.
	const said = busy ? busyLabel : empty;
	const message = itemCount > 0 ? null : said;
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
				? target.closest<HTMLElement>('[data-item-id]')?.dataset['itemId']
				: undefined;
		if (itemId === undefined || itemId === activeId) return;
		viewport.point(itemId);
		sessions.activate(session.id, itemId);
	});
	return (
		<div
			aria-busy={busy || undefined}
			aria-label={label}
			aria-multiselectable={checked === null ? undefined : true}
			className={styles['root']}
			data-follows-pointer={followsPointer}
			// With no item and nothing to say, as Quick Open before any file was opened, the field
			// stands alone, as VS Code's does, rather than above a blank block.
			hidden={message === ''}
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
							checked={
								checked === null || row.kind === 'separator' ? null : checked.includes(row.id)
							}
							index={index}
							itemCount={itemCount}
							key={row.kind === 'item' ? row.id : `separator-${String(index)}`}
							listId={id}
							position={position}
							row={row}
							sessionId={session.id}
							sessions={sessions}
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
