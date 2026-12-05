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
	/** What the list says while it holds no item. */
	readonly empty: string;
	/** The list's identity, which its items' extend. */
	readonly id: string;
	readonly label: string;
	readonly session: Extract<WorkbenchQuickInputSession, { readonly kind: 'pick' }>;
	readonly sessions: WorkbenchQuickInputSessions;
	readonly viewport: WorkbenchQuickPickViewport;
}

/** A pick's rows, of which only those in sight, near it and the active one are drawn. */
export function QuickPickList({
	empty,
	id,
	label,
	session,
	sessions,
	viewport,
}: QuickPickListProps): React.ReactNode {
	const { activeId, checked, frame, rows } = session;
	const listReference = React.useRef<HTMLDivElement>(null);
	const { drawn, height, itemCount } = useQuickPickView(listReference, viewport, rows, activeId);
	const settledEmpty = itemCount === 0 && frame.busy !== true;
	return (
		<div
			aria-label={label}
			aria-multiselectable={checked === null ? undefined : true}
			className={styles['root']}
			// With no item and nothing to say, as Quick Open before any file was opened, the field
			// stands alone, as VS Code's does, rather than above a blank block.
			hidden={settledEmpty && empty === ''}
			id={id}
			ref={listReference}
			role='listbox'
		>
			{settledEmpty ? (
				empty === '' ? null : (
					<div className={styles['empty']}>{empty}</div>
				)
			) : (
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
			)}
		</div>
	);
}
