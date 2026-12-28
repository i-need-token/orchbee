import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuSub,
	DropdownMenuSubContent,
} from '@orchbee/ui/components';
import { useMemoizedFn } from '@orchbee/foundation/react';
import { useImperativeHandle, type ReactNode, type Ref } from 'react';

import type {
	AgentConversationSource,
	ConversationControl,
} from '../../../../../../../../../../../agent-conversation-model';
import type { MenuFocus } from '../../../../hooks/useMenuFocus';
import type { ControlListActions, ShownControl } from '../../types/shown-control';
import { ControlOptions } from '../control-options/ControlOptions';
import styles from './ControlMenu.module.css';
import { useControlMenu } from './hooks/useControlMenu';
import { tabToOtherPart } from './utils/tabToOtherPart';

/** What a control's menu lets the bar do with it. */
export interface ControlMenuHandle {
	/** Opens the menu for a command typed in the input box, which gets the keys back as it closes. */
	readonly open: () => void;
}

interface ControlMenuProps {
	readonly ref?: Ref<ControlMenuHandle> | undefined;
	readonly shown: ShownControl;
	readonly source: AgentConversationSource;
	/** The button that opens the menu, or the row of the "More" menu that does where it is `nested`. */
	readonly trigger: ReactNode;
	readonly nested: boolean;
	/** The end of the button the menu keeps to, which is the one nearer the box's edge. */
	readonly align: 'end' | 'start';
	/** Hands the keys on as the menu closes. */
	readonly focus: MenuFocus;
	/** Opens and closes the Agent's own list of values; null where nothing can. */
	readonly list: ControlListActions | null;
	readonly onChoose: ((control: ConversationControl, optionId: string) => void) | null;
	/** What the menu has below the control's values. */
	readonly children: ReactNode;
}

/** One control's menu of values, opened by its button in the bar or from the bar's "More" menu. */
export function ControlMenu({
	align,
	children,
	focus,
	list,
	nested,
	onChoose,
	ref,
	shown,
	source,
	trigger,
}: ControlMenuProps): ReactNode {
	const { change, content, open, retry } = useControlMenu(shown, list);
	const openFromBox = useMemoizedFn(() => {
		focus.openedFromBox();
		change(true, { reason: 'none' });
	});
	useImperativeHandle(ref, () => ({ open: openFromBox }), [openFromBox]);
	const values = (
		<>
			<ControlOptions
				list={list}
				refusal={content.refusal}
				shown={content.shown}
				source={source}
				onChoose={onChoose}
				onRetry={retry}
			/>
			{children}
		</>
	);
	const model = shown.control.category === 'model';
	const width = model ? styles['model'] : undefined;
	const onKeyDown = model ? tabToOtherPart : undefined;
	return nested ? (
		<DropdownMenuSub open={open} onOpenChange={change}>
			{trigger}
			<DropdownMenuSubContent aria-label={shown.group} className={width} onKeyDown={onKeyDown}>
				{values}
			</DropdownMenuSubContent>
		</DropdownMenuSub>
	) : (
		<DropdownMenu
			open={open}
			onOpenChange={(next, details) => {
				focus.onOpenChange(next, details);
				change(next, details);
			}}
		>
			{trigger}
			<DropdownMenuContent
				align={align}
				aria-label={shown.group}
				className={width}
				finalFocus={focus.finalFocus}
				side='top'
				onKeyDown={onKeyDown}
			>
				{values}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
