import { type IntlShape, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { WorkbenchMachineMark } from '../../../../types/workbench-other-machines';
import type { WorkbenchPlacement } from '../../../../types/workbench-usage';
import { formatWorkbenchAgentProvider } from '../../../../utils/workbench-agent-names';
import { LimitMeter } from '../../../limit-meter/LimitMeter';
import { WorkbenchMachineMarkText } from '../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { pressingParts } from '../../model/account-parts';
import type { UsageAccount, UsageWindow } from '../../model/usageAccounts';
import { memberName } from '../../utils/memberName';
import { formatAllowance, formatReset } from '../../utils/time-format';
import { formatShare } from '../../utils/usage-format';
import { CutName } from '../../../cut-name/CutName';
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

const FIRST_ACCOUNTS = 3;
/** Stands where nothing is known. */
const NOTHING = '–';

/**
 * What every account may still use, the ones nearest to an end first: a line for each, and one more
 * for models with an allowance of their own. Every allowance names its length, since accounts have
 * different ones. A press on it shows what was used in its time.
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
	const all = pressingParts(accounts);
	const foldable = all.length > FIRST_ACCOUNTS + 1;
	const agents = all.map(([main]) => main?.agent);
	return (
		<section aria-labelledby={heading} className={styles['root']}>
			<h3 className={styles['title']} id={heading}>
				{intl.formatMessage(usagePageMessages.quota)}
			</h3>
			<div aria-labelledby={heading} className={styles['table']} role='table'>
				{all.slice(0, foldable && !open ? FIRST_ACCOUNTS : all.length).flatMap((parts, place) =>
					parts.map(({ agent, key, long, machine, models, name, plan, short }, index) => {
						const product = formatWorkbenchAgentProvider(intl, agent);
						const alone = agents.filter((other) => other === agent).length === 1;
						const mark = machineMark(machine);
						const title = alone ? product : memberName(intl, 'account', { key, name });
						const about = [
							...(models === null ? [] : [models]),
							...(index > 0 || plan === null ? [] : [plan.charAt(0).toUpperCase() + plan.slice(1)]),
						].join(' · ');
						// The mark says the Agent, and the first line of an account who it is.
						const words = [...(alone ? [] : [product]), title, mark?.name ?? '', about];
						const allowance = (kind: 'long' | 'short', window: UsageWindow | null) =>
							window === null ? null : (
								<Allowance
									intl={intl}
									now={now}
									shown={shown?.account === key && shown.window === kind}
									window={window}
									onShow={() => onShow({ account: key, window: kind })}
								/>
							);
						return (
							<div key={key} className={styles['row']} role='row'>
								<span
									aria-label={intl.formatList(
										words.filter((word) => word !== ''),
										{ style: 'narrow', type: 'conjunction' },
									)}
									className={styles['account']}
									role='rowheader'
								>
									<span className={styles['name']}>
										{index > 0 ? null : (
											<>
												<AgentProviderIcon
													agents={[agent]}
													gradientPrefix={`usage-limits-${place}`}
												/>
												<CutName text={title} />
												{mark === null ? null : <WorkbenchMachineMarkText lineEnd mark={mark} />}
											</>
										)}
									</span>
									<span className={styles['about']}>{about}</span>
								</span>
								{allowance('short', short)}
								{allowance('long', long)}
							</div>
						);
					}),
				)}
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
						: intl.formatMessage(usagePageMessages.quotaAll, { count: all.length })}
				</button>
			) : null}
		</section>
	);
}

interface AllowanceProps {
	readonly intl: IntlShape;
	readonly now: number;
	/** Whether the page shows this time. */
	readonly shown: boolean;
	readonly window: UsageWindow;
	readonly onShow: () => void;
}

/** One allowance: how long it runs, how much of it and of its time is gone, and when it starts again. */
function Allowance({ intl, now, onShow, shown, window }: AllowanceProps): React.ReactNode {
	const { estimated, minutes, span, used } = window;
	const said = (
		<>
			<span className={styles['length']}>{formatAllowance(intl, minutes)}</span>
			<span className={styles['meter']}>
				<LimitMeter now={now} window={window} />
			</span>
			<span>{used === null ? NOTHING : `${estimated ? '~' : ''}${formatShare(intl, used)}`}</span>
			<span className={styles['reset']}>
				{span === null ? '' : formatReset(intl, span.to, now)}
			</span>
		</>
	);
	return (
		<span className={styles['cell']} role='cell'>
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
