import {
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuSub,
	DropdownMenuSubContent,
} from '@orchbee/ui/components';
import { useImperativeHandle, type ReactNode, type Ref } from 'react';

import type {
	AgentConversationSource,
	ConversationControl,
} from '../../../../../../../../../../../agent-conversation-model';
import type { ControlListActions, ShownControl } from '../../types/shown-control';
import { ControlOptions } from '../control-options/ControlOptions';
import { useControlMenu } from './hooks/useControlMenu';

/** What a control's menu lets the bar do with it. */
export interface ControlMenuHandle {
	/** Opens the menu, as a press on its button would. */
	readonly open: () => void;
}

interface ControlMenuProps {
	readonly ref?: Ref<ControlMenuHandle> | undefined;
	readonly shown: ShownControl;
	readonly source: AgentConversationSource;
	/** The button that opens the menu, or the row of the "More" menu that does where it is `nested`. */
	readonly trigger: ReactNode;
	readonly nested: boolean;
	/** Opens and closes the Agent's own list of values; null where nothing can. */
	readonly list: ControlListActions | null;
	readonly onChoose: ((control: ConversationControl, optionId: string) => void) | null;
	/**
	 * Leaves the Agent's own list open where the conversation shows what the Agent draws, to pick with
	 * the keys a value the menu does not show; null where it cannot show there.
	 */
	readonly onInPlace: (() => void) | null;
	/** What the menu has below the control's values. */
	readonly children: ReactNode;
}

/** One control's menu of values, opened by its button in the bar or from the bar's "More" menu. */
export function ControlMenu({
	children,
	list,
	nested,
	onChoose,
	onInPlace,
	ref,
	shown,
	source,
	trigger,
}: ControlMenuProps): ReactNode {
	const { change, content, open, retry } = useControlMenu(shown, list);
	useImperativeHandle(ref, () => ({ open: () => change(true, { reason: 'trigger-press' }) }), [
		change,
	]);
	const values = (
		<>
			<ControlOptions
				list={list}
				refusal={content.refusal}
				shown={content.shown}
				source={source}
				onChoose={onChoose}
				onInPlace={onInPlace}
				onRetry={retry}
			/>
			{children}
		</>
	);
	return nested ? (
		<DropdownMenuSub open={open} onOpenChange={change}>
			{trigger}
			<DropdownMenuSubContent aria-label={shown.group}>{values}</DropdownMenuSubContent>
		</DropdownMenuSub>
	) : (
		<DropdownMenu open={open} onOpenChange={change}>
			{trigger}
			<DropdownMenuContent aria-label={shown.group} side='top'>
				{values}
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
