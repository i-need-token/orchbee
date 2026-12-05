import { Checkbox, Kbd, ProductIcon } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import * as React from 'react';

import type {
	WorkbenchQuickInputSessions,
	WorkbenchQuickPickRow,
} from '../../../../../../model/WorkbenchQuickInputSessions';
import { keepFocus } from '../../../../utils/keepFocus';
import { QuickPickButton } from '../../../quick-pick-button/QuickPickButton';
import styles from './QuickPickRow.module.css';

type QuickPickRange = readonly [start: number, end: number];

type QuickPickItem = Extract<WorkbenchQuickPickRow, { readonly kind: 'item' }>;

interface QuickPickRowProps {
	readonly active: boolean;
	/** Whether a pick of several has the item checked; null for a pick of one, and a separator. */
	readonly checked: boolean | null;
	/** The row's index, which the list measures it by. */
	readonly index: number;
	readonly itemCount: number;
	readonly listId: string;
	/** An item's place among the items, from 1. */
	readonly position: number;
	readonly row: WorkbenchQuickPickRow;
	readonly sessionId: number;
	readonly sessions: WorkbenchQuickInputSessions;
	/** The row's top edge among the rows, in CSS pixels. */
	readonly top: number;
}

/** An item of a pick, or the label of a section of them, at its place in the list. */
export const QuickPickRow = React.memo(function QuickPickRow({
	active,
	checked,
	index,
	itemCount,
	listId,
	position,
	row,
	sessionId,
	sessions,
	top,
}: QuickPickRowProps): React.ReactNode {
	const buttons =
		row.buttons.length === 0 ? null : (
			<RowButtons
				buttons={row.buttons}
				onPress={(buttonId) => {
					if (row.id !== null) sessions.pressButton(sessionId, row.id, buttonId);
				}}
			/>
		);
	if (row.kind === 'separator') {
		return (
			<div
				className={styles['section']}
				data-row-index={index}
				role='presentation'
				style={{ '--ob-comp-workbench-quick-pick-row-start': `${top}px` }}
			>
				<span className={styles['sectionLabel']}>{row.label}</span>
				{row.description === undefined ? null : (
					<span className={styles['sectionDescription']}>{row.description}</span>
				)}
				{buttons}
			</div>
		);
	}
	return (
		<div
			aria-label={row.accessibleName}
			aria-posinset={position}
			aria-selected={checked ?? active}
			aria-setsize={itemCount}
			className={styles['row']}
			data-checks={checked === null ? undefined : ''}
			data-highlighted={active}
			data-item-id={row.id}
			data-row-index={index}
			id={`${listId}-${row.id}`}
			role='option'
			style={{ '--ob-comp-workbench-quick-pick-row-start': `${top}px` }}
			onAuxClick={(event) => {
				if (event.button === 1) sessions.acceptInBackground(sessionId, row.id);
			}}
			onClick={() => {
				if (checked === null) sessions.accept(sessionId, row.id);
				else sessions.toggle(sessionId, row.id);
			}}
			onPointerDown={keepFocus}
		>
			<span className={styles['rowIcon']}>
				{checked === null ? null : (
					<Checkbox
						aria-hidden
						checked={checked}
						className={styles['check']}
						readOnly
						tabIndex={-1}
					/>
				)}
				<RowIcon icon={row.icon} />
			</span>
			<span className={styles['rowContent']} data-italic={row.italic ? '' : undefined}>
				<span className={styles['rowLabel']}>
					<HighlightedText ranges={row.highlights.label} text={row.label} />
				</span>
				{row.description === undefined ? null : (
					<span className={styles['rowDescription']}>
						<HighlightedText ranges={row.highlights.description} text={row.description} />
					</span>
				)}
			</span>
			{row.keys === undefined && buttons === null ? null : (
				<span className={styles['rowEnd']}>
					{row.keys === undefined ? null : <Kbd>{row.keys}</Kbd>}
					{buttons}
				</span>
			)}
		</div>
	);
});

function RowIcon({ icon }: { readonly icon: QuickPickItem['icon'] }): React.ReactNode {
	if (icon === undefined) return null;
	return icon.kind === 'file' ? (
		<FileIcon name={icon.name} path={icon.path} />
	) : (
		<ProductIcon name={icon.name} />
	);
}

/** A row's text with the spans the query matched highlighted, as VS Code's quick pick draws them. */
function HighlightedText({
	ranges,
	text,
}: {
	readonly ranges: readonly QuickPickRange[] | undefined;
	readonly text: string;
}): React.ReactNode {
	if (ranges === undefined || ranges.length === 0) return text;
	const parts: React.ReactNode[] = [];
	let position = 0;
	for (const [start, end] of ranges) {
		if (end <= start || end <= position) continue;
		const from = Math.max(position, start);
		if (position < from) parts.push(text.slice(position, from));
		parts.push(
			<span className={styles['highlight']} key={from}>
				{text.slice(from, end)}
			</span>,
		);
		position = end;
	}
	if (position < text.length) parts.push(text.slice(position));
	return parts;
}

/**
 * The buttons at a row's end, shown while the row is active or under the pointer, or always where the
 * pointer changes their icon.
 */
function RowButtons({
	buttons,
	onPress,
}: {
	readonly buttons: WorkbenchQuickPickRow['buttons'];
	readonly onPress: (buttonId: string) => void;
}): React.ReactNode {
	return (
		<span className={styles['rowButtons']}>
			{buttons.map(({ hoverIcon, icon, id, label }) => (
				<QuickPickButton
					hoverIcon={hoverIcon}
					icon={icon}
					key={id}
					label={label}
					onPress={() => onPress(id)}
				/>
			))}
		</span>
	);
}
