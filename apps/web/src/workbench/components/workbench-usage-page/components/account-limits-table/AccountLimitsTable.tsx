import { type IntlShape, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { WorkbenchMachineMark } from '../../../../types/workbench-other-machines';
import type { WorkbenchPlacement } from '../../../../types/workbench-usage';
import { formatWorkbenchAgentProvider } from '../../../../utils/workbench-agent-names';
import { LimitMeter } from '../../../limit-meter/LimitMeter';
import { WorkbenchMachineMarkText } from '../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { UsageAccount, UsageWindow } from '../../model/usageAccounts';
import { MINUTES_A_DAY } from '../../model/usage-clock';
import { memberName } from '../../utils/memberName';
import { formatLength, formatReset } from '../../utils/time-format';
import { formatShare } from '../../utils/usage-format';
import { CutName } from '../cut-name/CutName';
import styles from './AccountLimitsTable.module.css';

/** A cycle of an account, which the page can show alone. */
interface AccountCycle {
	/** The key of the account. */
	readonly account: string;
	readonly window: 'long' | 'short';
}

interface AccountLimitsTableProps {
	readonly accounts: readonly UsageAccount[];
	/** Names a machine other than this computer. */
	readonly machineMark: (machine: WorkbenchPlacement) => WorkbenchMachineMark | null;
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** The cycle that the page shows. */
	readonly shown: AccountCycle | null;
	readonly onShow: (cycle: AccountCycle) => void;
}

const FIRST_ROWS = 3;
const WEEK_MINUTES = 7 * MINUTES_A_DAY;
/** Stands where nothing is known. */
const NOTHING = '–';

/**
 * What every account may still use, the ones nearest to an end first. A press on an allowance shows
 * what was used in its time.
 */
export function AccountLimitsTable({
	accounts,
	machineMark,
	now,
	onShow,
	shown,
}: AccountLimitsTableProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const heading = React.useId();
	const [open, setOpen] = React.useState(false);
	if (accounts.length === 0) return null;
	const sorted = [...accounts].sort((left, right) => fullest(right) - fullest(left));
	const foldable = sorted.length > FIRST_ROWS + 1;
	const short = accounts.find((account) => account.short !== null)?.short?.minutes ?? null;
	return (
		<section aria-labelledby={heading} className={styles['root']}>
			<div className={styles['table']} data-short={short === null ? undefined : ''} role='table'>
				<div className={styles['head']} role='row'>
					<h3 className={styles['title']} id={heading}>
						{intl.formatMessage(usagePageMessages.quota)}
					</h3>
					{short === null ? null : <span role='columnheader'>{formatLength(intl, short)}</span>}
					<span role='columnheader'>{intl.formatMessage(usagePageMessages.quotaWeek)}</span>
				</div>
				{sorted.slice(0, foldable && !open ? FIRST_ROWS : sorted.length).map((account, place) => {
					const { agent, key, machine, plan } = account;
					const alone = accounts.filter((other) => other.agent === agent).length === 1;
					const folder = memberName(intl, 'account', { key, name: account.name });
					const mark = machineMark(machine);
					const about = [
						...(alone ? [] : [formatWorkbenchAgentProvider(intl, agent)]),
						...(plan === null ? [] : [plan.charAt(0).toUpperCase() + plan.slice(1)]),
					].join(' · ');
					const cell = (window: 'long' | 'short'): React.ReactNode => (
						<Allowance
							intl={intl}
							now={now}
							shown={shown?.account === key && shown.window === window}
							window={account[window]}
							onShow={() => onShow({ account: key, window })}
						/>
					);
					return (
						<div key={key} className={styles['row']} role='row'>
							<span className={styles['account']} role='cell'>
								<AgentProviderIcon agents={[agent]} gradientPrefix={`usage-limits-${place}`} />
								<span className={styles['name']}>
									<CutName text={alone ? formatWorkbenchAgentProvider(intl, agent) : folder} />
									{mark === null ? null : <WorkbenchMachineMarkText lineEnd mark={mark} />}
								</span>
								<span className={styles['about']}>{about}</span>
							</span>
							{short === null ? null : cell('short')}
							{cell('long')}
						</div>
					);
				})}
			</div>
			{foldable ? (
				<button
					aria-expanded={open}
					className={styles['fold']}
					type='button'
					onClick={() => setOpen(!open)}
				>
					{open
						? intl.formatMessage(usagePageMessages.listFewer)
						: intl.formatMessage(usagePageMessages.quotaAll, { count: sorted.length })}
				</button>
			) : null}
		</section>
	);
}

function fullest({ long, short }: UsageAccount): number {
	return Math.max(long?.used ?? -1, short?.used ?? -1);
}

interface AllowanceProps {
	readonly intl: IntlShape;
	readonly now: number;
	/** Whether the page shows this time. */
	readonly shown: boolean;
	/** Null where the account has none of this length. */
	readonly window: UsageWindow | null;
	readonly onShow: () => void;
}

/** One allowance: how much of it and of its time is gone, and when it starts again. */
function Allowance({ intl, now, onShow, shown, window }: AllowanceProps): React.ReactNode {
	if (window === null) return <span className={styles['none']} role='cell' />;
	const { estimated, minutes, span, used } = window;
	// The heading says a week; every other length names itself.
	const length =
		minutes !== null && minutes > MINUTES_A_DAY && minutes !== WEEK_MINUTES
			? [formatLength(intl, minutes)]
			: [];
	const said = (
		<>
			<span className={styles['meter']}>
				<LimitMeter now={now} window={window} />
			</span>
			<span className={styles['used']}>
				{used === null ? NOTHING : `${estimated ? '~' : ''}${formatShare(intl, used)}`}
			</span>
			<span className={styles['reset']}>
				{[...length, ...(span === null ? [] : [formatReset(intl, span.to, now)])].join(' · ')}
			</span>
		</>
	);
	return (
		<span role='cell'>
			{span === null ? (
				<span className={styles['allowance']}>{said}</span>
			) : (
				<button aria-pressed={shown} className={styles['allowance']} type='button' onClick={onShow}>
					{said}
				</button>
			)}
		</span>
	);
}
