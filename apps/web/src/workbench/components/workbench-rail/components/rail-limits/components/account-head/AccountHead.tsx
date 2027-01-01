import * as React from 'react';

import { AgentProviderIcon } from '../../../../../../../agent-provider-icon';
import { LimitRefresh } from '../../../../../limit-refresh/LimitRefresh';
import { isUntold } from '../../model/limit-accounts';
import type { AccountView } from '../../types/account-view';
import { LimitsHead } from '../limits-head/LimitsHead';
import { RailEye } from '../rail-eye/RailEye';

interface AccountHeadProps {
	/** What stands beside the title. */
	readonly children: React.ReactNode;
	readonly title: string;
	readonly view: AccountView;
}

/** The first line of an account's section: its Agent's mark, a title, and what a person can do with it. */
export function AccountHead({
	children,
	title,
	view: { account, asking, onAsk, onShow, shown },
}: AccountHeadProps): React.ReactNode {
	const gradientPrefix = React.useId();
	return (
		<LimitsHead
			mark={<AgentProviderIcon agents={[account.agent]} gradientPrefix={gradientPrefix} />}
			title={title}
			tools={
				<>
					{onAsk === undefined ? null : (
						<LimitRefresh
							agent={account.agent}
							asking={asking}
							quiet={!isUntold(account)}
							onAsk={onAsk}
						/>
					)}
					<RailEye shown={shown} onShow={onShow} />
				</>
			}
		>
			{children}
		</LimitsHead>
	);
}
