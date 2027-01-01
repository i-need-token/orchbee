import { type IntlShape, workbenchMessages } from '@orchbee/i18n';

import { formatWorkbenchAgentProvider } from '../../../../../utils/workbench-agent-names';
import { formatAllowance } from '../../../../workbench-usage-page/utils/time-format';
import { formatShare } from '../../../../workbench-usage-page/utils/usage-format';
import type { LimitAccount } from '../model/limit-accounts';

const LIST = { style: 'narrow', type: 'conjunction' } as const;

/**
 * What an account's ring says, for a person who does not see it; `machine` is another one the account
 * is on.
 */
export function limitsInWords(
	intl: IntlShape,
	{ agent, name, parts: [main] }: LimitAccount,
	machine: string | undefined,
): string {
	const windows = (main?.windows ?? []).map((window) =>
		intl.formatMessage(workbenchMessages.limitsUsed, {
			share: formatShare(intl, window.used),
			window: formatAllowance(intl, window.minutes),
		}),
	);
	return intl.formatList(
		[
			formatWorkbenchAgentProvider(intl, agent),
			name,
			...(machine === undefined ? [] : [`@${machine}`]),
			...(main === undefined ? [intl.formatMessage(workbenchMessages.limitsUntoldAll)] : windows),
		],
		LIST,
	);
}

/** What the one ring of the accounts nobody was told of says: that, and which Agents they are of. */
export function untoldInWords(intl: IntlShape, accounts: readonly LimitAccount[]): string {
	const agents = new Set(accounts.map(({ agent }) => formatWorkbenchAgentProvider(intl, agent)));
	return intl.formatList([intl.formatMessage(workbenchMessages.limitsUntoldAll), ...agents], LIST);
}
