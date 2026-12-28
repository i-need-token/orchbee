import { useMemoizedFn } from '@orchbee/foundation/react';
import {
	agentConversationMessages,
	agentConversationNavigationMessages,
	useOrchbeeIntl,
} from '@orchbee/i18n';
import {
	ContextMenu,
	ContextMenuContent,
	ContextMenuItem,
	ContextMenuTrigger,
	ProductIcon,
} from '@orchbee/ui/components';
import { memo, useMemo, useRef, useSyncExternalStore, type ReactNode } from 'react';

import { screenText, type AgentScreenRow } from '../../../../../../../agent-conversation-model';
import type { ConversationStatusLineLook } from '../../../../../../agent-conversation-view-ports';
import { trimmedRows } from '../../utils/trimmedRows';
import { LineAction } from '../line-action/LineAction';
import { ScreenRows } from '../screen-rows/ScreenRows';
import styles from './StatusLine.module.css';

interface StatusLineProps {
	/** How the person has it shown, in every conversation that takes that from there. */
	readonly look: ConversationStatusLineLook;
	readonly rows: readonly AgentScreenRow[];
	/** Hears that it could not be copied. */
	readonly onCopyFailed: () => void;
	/** Hears that the person hid it, whose place the keys were in. */
	readonly onHidden: () => void;
}

/**
 * How things stood as the person asked for the menu, before the press for it moved the keys or, on a
 * Mac, selected the word it was on.
 */
interface BeforeMenu {
	/** What had the keys, which has them again after. */
	readonly focus: HTMLElement | null;
	/** What the person had selected of the status line, which alone is copied then; null for nothing. */
	readonly selected: string | null;
}

/** What the person has selected within `element`; null for nothing. */
function selectedIn(element: HTMLElement | null): string | null {
	const selection = element?.ownerDocument.getSelection() ?? null;
	if (element === null || selection === null || selection.isCollapsed) return null;
	const within = element.contains(selection.anchorNode) && element.contains(selection.focusNode);
	return within ? selection.toString() : null;
}

/**
 * The status line the person has the Agent draw at the foot of its screen, under the input box as it
 * is under the Agent's own there. One of several lines folds to its first, and its menu, on a right
 * click or a long press, copies it or hides it, after which the menu of what names the conversation
 * brings it back. A screen reader finds it by its name and is told nothing as it changes, which it
 * does at every step of the Agent's.
 */
export const StatusLine = memo(function StatusLine({
	look,
	onCopyFailed,
	onHidden,
	rows,
}: StatusLineProps): ReactNode {
	const intl = useOrchbeeIntl();
	const shown = useSyncExternalStore(look.subscribe, look.current);
	const words = useRef<HTMLDivElement>(null);
	const before = useRef<BeforeMenu>({ focus: null, selected: null });
	/** Whether the person chose to hide it, which waits until the menu has closed. */
	const hides = useRef(false);
	const lines = useMemo(() => trimmedRows(rows), [rows]);
	const note = (): void => {
		const { activeElement } = document;
		before.current = {
			focus: activeElement instanceof HTMLElement ? activeElement : null,
			selected: selectedIn(words.current),
		};
	};
	const afterMenu = useMemoizedFn((): HTMLElement | false => {
		if (hides.current) {
			hides.current = false;
			look.show({ ...look.current(), hidden: true });
			onHidden();
			return false;
		}
		const { focus } = before.current;
		return focus?.isConnected === true && focus !== document.body
			? focus
			: (words.current ?? false);
	});
	const copy = (): void => {
		const text = before.current.selected ?? screenText(lines);
		navigator.clipboard.writeText(text).catch(onCopyFailed);
	};
	if (shown.hidden || lines.length === 0) return null;
	const folds = lines.length > 1;
	const folded = folds && shown.folded;
	return (
		<ContextMenu>
			<ContextMenuTrigger
				render={
					<section
						aria-label={intl.formatMessage(agentConversationNavigationMessages.statusLine)}
						className={styles['root']}
						data-folded={folded ? '' : undefined}
						onKeyDown={note}
						onPointerDown={note}
					/>
				}
			>
				<div ref={words} className={styles['words']} tabIndex={0}>
					<ScreenRows cut={folded} rows={folded ? lines.slice(0, 1) : lines} />
				</div>
				{folds ? (
					<span className={styles['fold']}>
						<LineAction
							icon={folded ? 'chevron-right' : 'chevron-down'}
							label={
								folded
									? intl.formatMessage(agentConversationMessages.showAll, { count: lines.length })
									: intl.formatMessage(agentConversationMessages.showLess)
							}
							onClick={() => look.show({ ...shown, folded: !folded })}
						/>
					</span>
				) : null}
			</ContextMenuTrigger>
			<ContextMenuContent finalFocus={afterMenu}>
				<ContextMenuItem onClick={copy}>
					<ProductIcon name='copy' size='menu-leading' />
					{intl.formatMessage(agentConversationNavigationMessages.statusLineCopy)}
				</ContextMenuItem>
				<ContextMenuItem
					onClick={() => {
						hides.current = true;
					}}
				>
					<ProductIcon name='eye-closed' size='menu-leading' />
					{intl.formatMessage(agentConversationNavigationMessages.statusLineHide)}
				</ContextMenuItem>
			</ContextMenuContent>
		</ContextMenu>
	);
});
