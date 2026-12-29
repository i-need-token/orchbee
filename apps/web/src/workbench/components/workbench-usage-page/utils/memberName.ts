import { type IntlShape, type MessageDescriptor, usagePageMessages } from '@orchbee/i18n';

import type { UsagePageSource } from '../../../types/workbench-usage-page';
import { formatWorkbenchAgentProvider } from '../../../utils/workbench-agent-names';
import type { UsageDimension, UsageMember } from '../model/usage-table';

const SPEEDS: ReadonlyMap<string, MessageDescriptor> = new Map([
	['fast', usagePageMessages.memberSpeedFast],
	['flex', usagePageMessages.memberSpeedFlex],
	['standard', usagePageMessages.memberSpeedStandard],
	['ultrafast', usagePageMessages.memberSpeedUltrafast],
]);

/** The model of an answer whose Agent did not write down which it was. */
const NO_MODEL = 'unknown';

/** The name a person knows one member of `dimension` by. */
export function memberName(
	intl: IntlShape,
	dimension: UsageDimension,
	member: UsageMember,
	machineName?: UsagePageSource['machineName'],
	titles?: ReadonlyMap<string, string>,
): string {
	switch (dimension) {
		case 'agent':
			return formatWorkbenchAgentProvider(intl, member.key);
		case 'conversation':
			return (
				titles?.get(member.key) ??
				intl.formatMessage(
					member.name === ''
						? usagePageMessages.memberOlderConversations
						: usagePageMessages.memberUntitled,
				)
			);
		case 'machine':
			return (member.machine !== undefined && machineName?.(member.machine)) || member.key;
		case 'project':
			return member.name || intl.formatMessage(usagePageMessages.memberNoFolder);
		case 'worktree':
			return member.name || intl.formatMessage(usagePageMessages.memberNoWorktree);
		case 'speed': {
			const speed = SPEEDS.get(member.key);
			return speed === undefined ? member.key : intl.formatMessage(speed);
		}
		case 'writer':
			return intl.formatMessage(
				member.key === 'main'
					? usagePageMessages.memberMainAgent
					: usagePageMessages.memberSubAgents,
			);
		case 'account':
			return member.name || intl.formatMessage(usagePageMessages.memberNoAccount);
		case 'model':
			return member.name === NO_MODEL
				? intl.formatMessage(usagePageMessages.memberNoModel)
				: member.name;
	}
}
