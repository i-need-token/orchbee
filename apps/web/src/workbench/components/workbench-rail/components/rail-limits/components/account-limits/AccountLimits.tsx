import { type IntlShape, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../../../agent-provider-icon';
import type { LimitsAsking } from '../../../../../../types/workbench-limits';
import type { WorkbenchMachineMark } from '../../../../../../types/workbench-other-machines';
import { formatWorkbenchAgentProvider } from '../../../../../../utils/workbench-agent-names';
import { LimitMeter } from '../../../../../limit-meter/LimitMeter';
import { isLimitScarce } from '../../../../../limit-meter/utils/isLimitScarce';
import { usedUpAt } from '../../../../../limit-meter/utils/usedUpAt';
import { minuteOnClock } from '../../../../../workbench-usage-page/model/usage-clock';
import {
	formatAllowance,
	formatReset,
	formatTime,
} from '../../../../../workbench-usage-page/utils/time-format';
import { WorkbenchMachineMarkText } from '../../../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { formatShare } from '../../../../../workbench-usage-page/utils/usage-format';
import type { LimitAccount } from '../../model/limit-accounts';
import { toldInWords } from '../../utils/limit-words';
import styles from './AccountLimits.module.css';

interface AccountLimitsProps {
	readonly account: LimitAccount;
	/** What became of the last press on refresh. */
	readonly asking: LimitsAsking | undefined;
	/** Names the machine it is used on; absent for this computer. */
	readonly machineMark: WorkbenchMachineMark | undefined;
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** Whether the rail shows the account. */
	readonly shown: boolean;
	/** Has the Agent's own command say it once; absent where it cannot. */
	readonly onAsk: (() => void) | undefined;
	/** Has the rail show the account, or hide it. */
	readonly onShow: () => void;
}

/** Why the last press on refresh brought nothing; null once something was told since. */
function refusalOf(
	intl: IntlShape,
	{ agent, told }: LimitAccount,
	asking: LimitsAsking | undefined,
): string | null {
	if (asking?.kind !== 'refused' || (told !== null && told > asking.at)) return null;
	const product = { agent: formatWorkbenchAgentProvider(intl, agent) };
	switch (asking.reason) {
		case 'signed-out':
			return intl.formatMessage(workbenchMessages.limitsSignedOut, product);
		case 'no-plan':
			return intl.formatMessage(workbenchMessages.limitsNoPlan);
		case 'too-soon':
			if (asking.until === undefined || asking.until <= Date.now()) return null;
			return intl.formatMessage(workbenchMessages.limitsTooSoon, {
				time: formatTime(intl, minuteOnClock(asking.until)),
			});
		case 'outdated':
			return intl.formatMessage(workbenchMessages.limitsOutdated, product);
		// No press is refused so.
		case 'person-only':
			return null;
		case 'failed':
			return intl.formatMessage(workbenchMessages.limitsFailed, product);
	}
}

/**
 * Everything one account may still use: whose it is, how old that is, and a meter for each allowance,
 * with those of single models after what all share.
 */
export function AccountLimits({
	account,
	asking,
	machineMark,
	now,
	onAsk,
	onShow,
	shown,
}: AccountLimitsProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const gradientPrefix = React.useId();
	const { agent, name, parts, plan, told } = account;
	const product = formatWorkbenchAgentProvider(intl, agent);
	const isAsking = asking?.kind === 'asking';
	const refusal = refusalOf(intl, account, asking);
	const refreshWords = intl.formatMessage(
		isAsking ? workbenchMessages.limitsAsking : workbenchMessages.limitsRefresh,
		{ agent: product },
	);
	/** An account in the rail has a ring there, of two halves for two allowances. */
	const halfOf = (part: number, place: number, count: number): 'left' | 'right' | undefined => {
		if (!shown || part > 0 || count < 2) return undefined;
		return place === 0 ? 'left' : 'right';
	};
	const showWords = intl.formatMessage(
		shown ? workbenchMessages.limitsHide : workbenchMessages.limitsShow,
	);
	const untold = isAsking ? refreshWords : intl.formatMessage(workbenchMessages.limitsUntold);
	const note = refusal ?? (parts.length === 0 ? untold : null);
	const facts = [
		name,
		...(plan === null ? [] : [plan.charAt(0).toUpperCase() + plan.slice(1)]),
		...(told === null ? [] : [toldInWords(intl, told, now)]),
	];
	return (
		<section aria-label={`${product} ${name}`} className={styles['root']}>
			<div className={styles['head']}>
				<span className={styles['mark']}>
					<AgentProviderIcon agents={[agent]} gradientPrefix={gradientPrefix} />
				</span>
				<span className={styles['product']}>{product}</span>
				{machineMark === undefined ? null : (
					<span className={styles['machine']}>
						<WorkbenchMachineMarkText lineEnd mark={machineMark} />
					</span>
				)}
				<span className={styles['tools']}>
					{onAsk === undefined ? null : (
						<Tooltip>
							<TooltipTrigger
								render={
									<button
										aria-disabled={isAsking || undefined}
										aria-label={refreshWords}
										className={styles['tool']}
										data-asking={isAsking ? '' : undefined}
										type='button'
										onClick={onAsk}
									/>
								}
							>
								<ProductIcon name='refresh' />
							</TooltipTrigger>
							<TooltipContent side='top'>{refreshWords}</TooltipContent>
						</Tooltip>
					)}
					{parts.length === 0 ? null : (
						<Tooltip>
							<TooltipTrigger
								render={
									<button
										aria-label={intl.formatMessage(workbenchMessages.limitsShow)}
										aria-pressed={shown}
										className={styles['tool']}
										type='button'
										onClick={onShow}
									/>
								}
							>
								<ProductIcon name={shown ? 'eye' : 'eye-closed'} />
							</TooltipTrigger>
							<TooltipContent side='top'>{showWords}</TooltipContent>
						</Tooltip>
					)}
				</span>
			</div>
			<p className={styles['facts']}>{facts.join(' · ')}</p>
			{parts.length === 0 ? null : (
				<div className={styles['limits']}>
					{parts.flatMap(({ models, windows }, part) =>
						windows.map((window, place) => {
							const { minutes, span, used } = window;
							const end = usedUpAt(window, now);
							return (
								<div
									key={`${models ?? ''} ${minutes}`}
									className={styles['limit']}
									data-scarce={isLimitScarce(used) ? '' : undefined}
								>
									<span>
										{[...(models === null ? [] : [models]), formatAllowance(intl, minutes)].join(
											' · ',
										)}
									</span>
									<span className={styles['reset']}>
										{span === null
											? null
											: intl.formatMessage(workbenchMessages.limitsResets, {
													when: formatReset(intl, span.to, now),
												})}
									</span>
									<span className={styles['share']}>
										{intl.formatMessage(workbenchMessages.limitsShare, {
											share: formatShare(intl, used),
										})}
									</span>
									<LimitMeter
										half={halfOf(part, place, windows.length)}
										now={now}
										window={window}
									/>
									{end === null ? null : (
										<span className={styles['pace']}>
											{intl.formatMessage(workbenchMessages.limitsPace, {
												when: formatReset(intl, end, now),
											})}
										</span>
									)}
								</div>
							);
						}),
					)}
				</div>
			)}
			{note === null ? null : (
				<p className={styles['note']} role='status'>
					{note}
				</p>
			)}
		</section>
	);
}
