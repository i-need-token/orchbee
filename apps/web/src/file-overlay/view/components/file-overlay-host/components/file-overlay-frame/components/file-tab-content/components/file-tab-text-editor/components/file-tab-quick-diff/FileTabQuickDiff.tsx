import { sourceControlMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import {
	Button,
	Kbd,
	ProductIcon,
	Select,
	SelectContent,
	SelectItem,
	SelectTrigger,
	SelectValue,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import { useSyncExternalStore, type ComponentProps, type MouseEvent, type ReactNode } from 'react';
import { createPortal } from 'react-dom';

import type {
	CodeEditorQuickDiff,
	CodeEditorQuickDiffKind,
	loadCodeEditor,
} from '../../../../../../../../../../../../code-editor';
import type { FileResource } from '../../../../../../../../../../../../file-session';
import { FILE_OVERLAY_QUICK_DIFF_ACTION_IDS } from '../../../../../../../../../../../file-overlay-actions';
import { useFileOverlayHostEditor } from '../../../../../../../../contexts/file-overlay-host-store';
import { useFileTabQuickDiffActions } from './hooks/useFileTabQuickDiffActions';
import styles from './FileTabQuickDiff.module.css';

type TextDocument = ComponentProps<
	Awaited<ReturnType<typeof loadCodeEditor>>['CodeEditorTextView']
>['document'];

interface FileTabQuickDiffProps {
	/** The file's text. */
	readonly document: TextDocument;
	readonly name: string;
	readonly quickDiff: CodeEditorQuickDiff;
	readonly resource: FileResource;
	readonly tabId: string;
}

interface FileTabQuickDiffButton {
	readonly actionId: string;
	readonly icon: ProductIconName;
	readonly label: MessageDescriptor;
}

/** VS Code's `scm/change/title`, for a change against the index. */
const GIT_BUTTONS: readonly FileTabQuickDiffButton[] = [
	{
		actionId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.stage,
		icon: 'add',
		label: sourceControlMessages.stageChange,
	},
	{
		actionId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.revert,
		icon: 'discard',
		label: sourceControlMessages.revertChange,
	},
];
const BUTTONS: readonly FileTabQuickDiffButton[] = [
	{
		actionId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.showNext,
		icon: 'arrow-down',
		label: sourceControlMessages.showNextChange,
	},
	{
		actionId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.showPrevious,
		icon: 'arrow-up',
		label: sourceControlMessages.showPreviousChange,
	},
	{
		actionId: FILE_OVERLAY_QUICK_DIFF_ACTION_IDS.close,
		icon: 'close',
		label: sourceControlMessages.closeQuickDiff,
	},
];

/** What VS Code's Git calls its versions in Quick Diff. */
const BASES: Readonly<Record<CodeEditorQuickDiffKind, MessageDescriptor>> = {
	primary: sourceControlMessages.quickDiffWorkingTree,
	secondary: sourceControlMessages.quickDiffIndex,
};

/** Leaves the keys where they are, as a press on the bar beside its controls is no ask for them. */
function keepFocus(event: MouseEvent): void {
	if (event.target instanceof Element && event.target.closest('button') === null) {
		event.preventDefault();
	}
}

/**
 * The title bar of VS Code's Quick Diff peek in a file's editor: the file's name, which change of
 * which version shows, and the buttons that stage or undo it, move to the next or the previous one
 * and close the peek. Where several versions have a change at these lines, a list switches between
 * them.
 */
export function FileTabQuickDiff({
	document,
	name,
	quickDiff,
	resource,
	tabId,
}: FileTabQuickDiffProps): ReactNode {
	const intl = useOrchbeeIntl();
	const peek = useSyncExternalStore(quickDiff.subscribe, quickDiff.peek);
	useFileTabQuickDiffActions({ document, quickDiff, resource, tabId });
	if (peek === null) return null;
	const { count, kind, kinds, position } = peek;
	const switches = kinds.length > 1;
	const bases = kinds.map((value) => ({ label: intl.formatMessage(BASES[value]), value }));
	const detail = switches
		? intl.formatMessage(sourceControlMessages.quickDiffDetail, { count, position })
		: intl.formatMessage(sourceControlMessages.quickDiffDetailOf, {
				count,
				label: intl.formatMessage(BASES[kind]),
				position,
			});
	const buttons = kind === 'primary' ? [...GIT_BUTTONS, ...BUTTONS] : BUTTONS;
	return createPortal(
		<div className={styles['root']} data-slot='file-tab-quick-diff' onMouseDown={keepFocus}>
			{switches ? (
				<Select<CodeEditorQuickDiffKind>
					items={bases}
					value={kind}
					onValueChange={(next) => {
						if (next !== null) quickDiff.switchTo(next);
					}}
				>
					<SelectTrigger
						aria-label={intl.formatMessage(sourceControlMessages.quickDiffBase)}
						className={styles['base']}
						size='sm'
					>
						<SelectValue />
					</SelectTrigger>
					<SelectContent align='start'>
						{bases.map(({ label, value }) => (
							<SelectItem key={value} value={value}>
								{label}
							</SelectItem>
						))}
					</SelectContent>
				</Select>
			) : null}
			<span className={styles['name']}>{name}</span>
			<span className={styles['detail']}>{detail}</span>
			<span className={styles['buttons']}>
				{buttons.map(({ actionId, icon, label }) => (
					<QuickDiffButton
						actionId={actionId}
						icon={icon}
						key={actionId}
						label={intl.formatMessage(label)}
					/>
				))}
			</span>
		</div>,
		peek.title,
	);
}

interface QuickDiffButtonProps {
	readonly actionId: string;
	readonly icon: ProductIconName;
	readonly label: string;
}

/** One button of the title bar, whose tooltip names it with the keys that run it. */
function QuickDiffButton({ actionId, icon, label }: QuickDiffButtonProps): ReactNode {
	const { actionRuntime, actionScope, shortcutLabelForAction } = useFileOverlayHostEditor();
	const shortcut = shortcutLabelForAction(actionId);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						className={styles['button']}
						size='icon-xs'
						variant='ghost'
						onClick={() => {
							actionRuntime.execute(actionId, undefined, { scope: actionScope, source: 'button' });
						}}
					/>
				}
			>
				<ProductIcon name={icon} />
			</TooltipTrigger>
			<TooltipContent align='end' side='bottom'>
				{label}
				{shortcut === undefined ? null : <Kbd>{shortcut}</Kbd>}
			</TooltipContent>
		</Tooltip>
	);
}
