import { Checkbox, Kbd, ProductIcon } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import * as React from 'react';

import { SearchMatchText } from '../../../../../../../search-match';
import { AgentStateGlyph } from '../../../../../../../agent-state-glyph';
import { NavigationIcon } from '../../../../../../../navigation-icon';
import type { WorkbenchQuickPickListPort } from '../../../../model/workbench-quick-pick-list-port';
import type { WorkbenchQuickPickRow } from '../../../../model/workbench-quick-pick-row';
import { keepFocus } from '../../../../utils/keepFocus';
import { QuickPickButton } from '../../../quick-pick-button/QuickPickButton';
import styles from './QuickPickRow.module.css';

type QuickPickItem = Extract<WorkbenchQuickPickRow, { readonly kind: 'item' }>;

interface QuickPickRowProps {
	readonly active: boolean;
	/** Whether a pick of several has the item checked; null for a list of one choice, and no item. */
	readonly checked: boolean | null;
	/** The row's index, which the list measures it by. */
	readonly index: number;
	readonly itemCount: number;
	readonly listId: string;
	readonly port: WorkbenchQuickPickListPort;
	/** An item's place among the items, from 1. */
	readonly position: number;
	readonly row: WorkbenchQuickPickRow;
	/** The row's top edge among the rows, in CSS pixels. */
	readonly top: number;
}

/** An item of a list, the label of a section of them, or a line of words, at its place in the list. */
export const QuickPickRow = React.memo(function QuickPickRow({
	active,
	checked,
	index,
	itemCount,
	listId,
	port,
	position,
	row,
	top,
}: QuickPickRowProps): React.ReactNode {
	if (row.kind === 'message') {
		return (
			<div
				className={styles['message']}
				data-row-index={index}
				role='presentation'
				style={{ '--ob-comp-workbench-quick-pick-row-start': `${top}px` }}
			>
				<span className={styles['messageText']}>{row.text}</span>
			</div>
		);
	}
	const buttons =
		row.buttons.length === 0 ? null : (
			<RowButtons
				buttons={row.buttons}
				onPress={(buttonId) => {
					if (row.id !== null) port.pressButton(row.id, buttonId);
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
	const disabled = row.disabled === true;
	return (
		<div
			aria-disabled={disabled || undefined}
			aria-label={row.accessibleName}
			aria-posinset={position}
			aria-selected={checked ?? active}
			aria-setsize={itemCount}
			className={styles['row']}
			data-checks={checked === null ? undefined : ''}
			data-dimmed={row.dimmed === true ? '' : undefined}
			data-disabled={disabled ? '' : undefined}
			data-highlighted={active}
			data-item-id={row.id}
			data-leads={row.leads === true ? '' : undefined}
			data-row-index={index}
			id={`${listId}-${row.id}`}
			role='option'
			style={{ '--ob-comp-workbench-quick-pick-row-start': `${top}px` }}
			onAuxClick={(event) => {
				if (event.button === 1 && !disabled) port.acceptInBackground(row.id);
			}}
			onClick={() => {
				if (disabled) return;
				if (checked === null) port.accept(row.id);
				else port.toggle(row.id);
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
				<RowIcon icon={row.icon} quiet={disabled || row.dimmed === true} />
			</span>
			<span className={styles['rowContent']} data-italic={row.italic ? '' : undefined}>
				<span className={styles['rowLabel']}>
					<SearchMatchText ranges={row.highlights.label} text={row.label} />
				</span>
				{row.description === undefined ? null : (
					<RowDescription
						folder={row.folderDescription === true}
						ranges={row.highlights.description}
						text={row.description}
					/>
				)}
			</span>
			<RowEnd buttons={buttons} item={row} />
		</div>
	);
});

/** What follows the label; a folder gives way from its start, while it reads left to right. */
function RowDescription({
	folder,
	ranges,
	text,
}: {
	readonly folder: boolean;
	readonly ranges: QuickPickItem['highlights']['description'];
	readonly text: string;
}): React.ReactNode {
	const matched = <SearchMatchText ranges={ranges} text={text} />;
	return folder ? (
		<span className={styles['rowDescription']} data-folder=''>
			<bdi dir='ltr'>{matched}</bdi>
		</span>
	) : (
		<span className={styles['rowDescription']}>{matched}</span>
	);
}

function RowIcon({
	icon,
	quiet,
}: {
	readonly icon: QuickPickItem['icon'];
	/** Whether the row is grey, as one that cannot run: an icon of its own color then goes grey too. */
	readonly quiet: boolean;
}): React.ReactNode {
	switch (icon?.kind) {
		case undefined:
			return null;
		case 'navigation':
			return <NavigationIcon plain={quiet} size='inline' view={icon.view} />;
		case 'agent':
			return <AgentStateGlyph status={icon.status} />;
		case 'file':
			return <FileIcon name={icon.name} path={icon.path} />;
		case 'product':
			return <ProductIcon name={icon.name} />;
	}
}

/** The keys that do what the item does, or words in their place, then the row's buttons. */
function RowEnd({
	buttons,
	item,
}: {
	readonly buttons: React.ReactNode;
	readonly item: QuickPickItem;
}): React.ReactNode {
	const { end, keys } = item;
	if (keys === undefined && end === undefined && buttons === null) return null;
	return (
		<span className={styles['rowEnd']}>
			{keys === undefined ? null : <Kbd className={styles['keys']}>{keys}</Kbd>}
			{end === undefined ? null : (
				<span className={styles['endText']} data-tone={end.tone}>
					{end.text}
				</span>
			)}
			{buttons}
		</span>
	);
}

/**
 * The buttons at a row's end, shown while the row is active or under the pointer, or always where the
 * pointer changes their icon.
 */
function RowButtons({
	buttons,
	onPress,
}: {
	readonly buttons: QuickPickItem['buttons'];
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
