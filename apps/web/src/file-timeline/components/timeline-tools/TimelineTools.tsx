import { fileTimelineMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	DropdownMenuCheckboxItem,
	DropdownMenuGroup,
	DropdownMenuItem,
	DropdownMenuSeparator,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import { ViewSectionMenuTool, ViewSectionTool } from '../../../view-section';
import { LOCAL_HISTORY_ACTION_IDS } from '../../actions/local-history-action-ids';
import { TIMELINE_ACTION_IDS } from '../../actions/timeline-action-ids';
import type { TimelineCommands } from '../../hooks/useTimelineCommands';
import type { TimelineState } from '../../model/TimelineModel';

interface TimelineToolsProps {
	readonly commands: TimelineCommands;
	readonly state: TimelineState;
}

/** VS Code's timeline title: Pin or Unpin, Refresh, the filter of sources, and the other commands. */
export function TimelineTools({ commands, state }: TimelineToolsProps): ReactNode {
	const intl = useOrchbeeIntl();
	const pinning = state.pinned ? TIMELINE_ACTION_IDS.unpin : TIMELINE_ACTION_IDS.pin;
	const more = [
		{
			actionId: TIMELINE_ACTION_IDS.pinWorkspace,
			label: intl.formatMessage(fileTimelineMessages.pinWorkspace),
		},
		{
			actionId: LOCAL_HISTORY_ACTION_IDS.findEntry,
			label: intl.formatMessage(fileTimelineMessages.findEntry),
		},
	];
	return (
		<>
			<ViewSectionTool
				icon={state.pinned ? 'pin' : 'pin-outline'}
				label={intl.formatMessage(
					state.pinned ? fileTimelineMessages.unpin : fileTimelineMessages.pin,
				)}
				onPress={() => commands.run({ actionId: pinning, input: undefined }, 'button')}
			/>
			<ViewSectionTool
				icon='refresh'
				label={intl.formatMessage(fileTimelineMessages.refresh)}
				onPress={() =>
					commands.run({ actionId: TIMELINE_ACTION_IDS.refresh, input: undefined }, 'button')
				}
			/>
			<ViewSectionMenuTool
				icon='filter'
				label={intl.formatMessage(fileTimelineMessages.filter)}
				menu={(choose) => (
					<DropdownMenuGroup>
						{state.sources.map(({ id, title }) => {
							const command = {
								actionId: TIMELINE_ACTION_IDS.toggleSource,
								input: { source: id },
							};
							return (
								<DropdownMenuCheckboxItem
									checked={commands.offered(command, 'menu')?.checked === true}
									closeOnClick
									key={id}
									onCheckedChange={() => choose(() => commands.run(command, 'menu'))}
								>
									{intl.formatMessage(title)}
								</DropdownMenuCheckboxItem>
							);
						})}
					</DropdownMenuGroup>
				)}
			/>
			<ViewSectionMenuTool
				icon='ellipsis'
				label={intl.formatMessage(fileTimelineMessages.moreActions)}
				menu={(choose) =>
					more
						.map(({ actionId, label }) => ({
							command: { actionId, input: undefined },
							label,
						}))
						.filter(({ command }) => commands.offered(command, 'menu') !== null)
						.map(({ command, label }, index) => (
							<DropdownMenuGroup key={command.actionId}>
								{index > 0 ? <DropdownMenuSeparator /> : null}
								<DropdownMenuItem onClick={() => choose(() => commands.run(command, 'menu'))}>
									{label}
								</DropdownMenuItem>
							</DropdownMenuGroup>
						))
				}
			/>
		</>
	);
}
