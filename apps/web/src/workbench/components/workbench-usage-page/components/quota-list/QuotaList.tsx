import { type IntlShape, usagePageMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { WorkbenchMachineMark } from '../../../../types/workbench-other-machines';
import type { WorkbenchPlacement } from '../../../../types/workbench-usage';
import { formatWorkbenchAgentProvider } from '../../../../utils/workbench-agent-names';
import { WorkbenchMachineMarkText } from '../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import type { UsageAccount, UsageWindow } from '../../model/usageAccounts';
import { MINUTES_A_DAY, minuteOnClock } from '../../model/usage-clock';
import { formatNames } from '../../utils/formatNames';
import { memberName } from '../../utils/memberName';
import { formatLength, formatTold } from '../../utils/time-format';
import { formatTokens } from '../../utils/usage-format';
import { CutName } from '../cut-name/CutName';
import { QuotaMeter } from './components/quota-meter/QuotaMeter';
import styles from './QuotaList.module.css';

/** A cycle of an account, which the page can show alone. */
interface QuotaCycle {
	/** The key of the account. */
	readonly account: string;
	readonly window: 'long' | 'short';
}

interface QuotaListProps {
	readonly accounts: readonly UsageAccount[];
	/** Names a machine other than this computer. */
	readonly machineMark: (machine: WorkbenchPlacement) => WorkbenchMachineMark | null;
	/** The minute it is on the person's clock. */
	readonly now: number;
	/** The cycle that the page shows. */
	readonly shown: QuotaCycle | null;
	/** What each account used in its cycle, by its key. */
	readonly tokens: ReadonlyMap<string, number>;
	/** Agents that were used and keep no record of their allowances, by their names. */
	readonly unknown: readonly string[];
	readonly onShow: (cycle: QuotaCycle) => void;
}

type Column = 'account' | 'long' | 'long-end' | 'short' | 'short-end' | 'tokens' | 'told';

interface Order {
	readonly by: Column;
	/** Whether what the column is mostly looked at for comes last. */
	readonly turned: boolean;
}

/** The allowances closest to their end are what people look for. */
const FIRST_ORDER: Order = { by: 'long', turned: false };
const FIRST_ROWS = 8;
const WEEK_MINUTES = 7 * MINUTES_A_DAY;

/**
 * How much of its allowance every account used and when that starts again, a line for each. The
 * columns sort the list, and a press on an allowance shows what was used in its time.
 */
export function QuotaList({
	accounts,
	machineMark,
	now,
	onShow,
	shown,
	tokens,
	unknown,
}: QuotaListProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const heading = React.useId();
	const [open, setOpen] = React.useState(false);
	const [order, setOrder] = React.useState(FIRST_ORDER);
	if (accounts.length === 0 && unknown.length === 0) return null;
	const sorted = sortedAccounts(accounts, tokens, order, intl);
	const foldable = sorted.length > FIRST_ROWS + 1;
	const short = accounts.some((account) => account.short !== null);
	const lengthsOf = (window: 'long' | 'short'): ReadonlySet<number | null> =>
		new Set(accounts.flatMap((account) => account[window]?.minutes ?? []));
	const [shortLengths, longLengths] = [lengthsOf('short'), lengthsOf('long')];
	const [shortLength = null] = shortLengths;
	const weekly = [...longLengths].every((minutes) => minutes === WEEK_MINUTES);
	const estimated = new Set(
		accounts
			.filter((account) => account.long?.estimated || account.short?.estimated)
			.map(({ agent }) => formatWorkbenchAgentProvider(intl, agent)),
	);
	const head = (column: Column, text: string): React.ReactNode => {
		const sorts = order.by === column;
		// The first press brings the nearest time, the first name or the largest amount to the top.
		const rises = (column === 'account' || column.endsWith('-end')) !== order.turned;
		const direction = rises ? 'ascending' : 'descending';
		return (
			<span
				aria-sort={sorts ? direction : 'none'}
				className={styles['column']}
				data-column={column}
				role='columnheader'
			>
				<button
					className={styles['sort']}
					type='button'
					onClick={() => setOrder({ by: column, turned: sorts && !order.turned })}
				>
					{text}
					{sorts ? <ProductIcon name={rises ? 'arrow-up' : 'arrow-down'} /> : null}
				</button>
			</span>
		);
	};
	const meter = (account: UsageAccount, name: string, window: 'long' | 'short') => (
		<QuotaMeter
			label={intl.formatMessage(usagePageMessages.quotaShow, { account: name })}
			now={now}
			shown={shown?.account === account.key && shown.window === window}
			window={account[window]}
			onShow={() => onShow({ account: account.key, window })}
		/>
	);
	return (
		<section aria-labelledby={heading} className={styles['root']}>
			<h3 className={styles['title']} id={heading}>
				{intl.formatMessage(usagePageMessages.quota)}
			</h3>
			{accounts.length === 0 ? null : (
				<div
					aria-labelledby={heading}
					className={styles['table']}
					data-short={short ? '' : undefined}
					role='table'
				>
					<div className={styles['head']} role='row'>
						{head('account', intl.formatMessage(usagePageMessages.quotaAccount))}
						{short ? (
							<>
								{head(
									'short',
									shortLengths.size > 1 || shortLength === null
										? intl.formatMessage(usagePageMessages.quotaShort)
										: formatLength(intl, shortLength),
								)}
								{head('short-end', intl.formatMessage(usagePageMessages.quotaResets))}
							</>
						) : null}
						{head(
							'long',
							intl.formatMessage(
								weekly && longLengths.size > 0
									? usagePageMessages.quotaWeek
									: usagePageMessages.quotaUsed,
							),
						)}
						{head('long-end', intl.formatMessage(usagePageMessages.quotaResets))}
						{head('tokens', intl.formatMessage(usagePageMessages.quotaTokens))}
						{head('told', intl.formatMessage(usagePageMessages.quotaAsOf))}
					</div>
					{sorted.slice(0, foldable && !open ? FIRST_ROWS : sorted.length).map((account, place) => {
						const { agent, key, long, machine, models, plan, told } = account;
						const alone = accounts.filter((other) => other.agent === agent).length === 1;
						const length = long?.minutes ?? null;
						const folder = memberName(intl, 'account', { key, name: account.name });
						const name = alone ? formatWorkbenchAgentProvider(intl, agent) : folder;
						const about = [
							...(alone ? [folder] : []),
							...(plan === null ? [] : [plan.charAt(0).toUpperCase() + plan.slice(1)]),
							...(models === null ? [] : [models]),
							...(weekly || length === null ? [] : [formatLength(intl, length)]),
						].join(' · ');
						const mark = machineMark(machine);
						const used = tokens.get(key);
						return (
							<div key={key} className={styles['row']} role='row'>
								<span className={styles['account']} role='cell'>
									<AgentProviderIcon agents={[agent]} gradientPrefix={`usage-quota-${place}`} />
									<span className={styles['name']}>
										<CutName text={name} />
									</span>
									{mark === null ? null : (
										<span className={styles['machine']}>
											<WorkbenchMachineMarkText lineEnd mark={mark} />
										</span>
									)}
									<span className={styles['about']}>{about}</span>
								</span>
								{short ? meter(account, name, 'short') : null}
								{meter(account, name, 'long')}
								<span className={styles['amount']} data-column='tokens' role='cell'>
									{used === undefined ? '' : formatTokens(intl, used)}
								</span>
								<span className={styles['told']} data-column='told' role='cell'>
									{told === null ? null : formatTold(intl, minuteOnClock(told), now)}
									{told === null && long?.estimated === true
										? intl.formatMessage(usagePageMessages.quotaEstimated)
										: null}
								</span>
							</div>
						);
					})}
				</div>
			)}
			{foldable ? (
				<button
					aria-expanded={open}
					className={styles['fold']}
					type='button'
					onClick={() => setOpen(!open)}
				>
					{open
						? intl.formatMessage(usagePageMessages.listFewer)
						: intl.formatMessage(usagePageMessages.listAll, { count: sorted.length })}
				</button>
			) : null}
			<div className={styles['notes']}>
				{accounts.some(({ long, short: brief }) => endOf(long ?? brief) !== null) ? (
					<p>
						<svg aria-hidden='true' className={styles['tick']}>
							<rect height='100%' rx={1} width='100%' />
						</svg>
						{intl.formatMessage(usagePageMessages.quotaGone)}
					</p>
				) : null}
				{estimated.size === 0 ? null : (
					<p>
						{intl.formatMessage(usagePageMessages.quotaEstimates, {
							agents: formatNames(intl, [...estimated]),
						})}
					</p>
				)}
				{unknown.length === 0 ? null : (
					<p>
						{intl.formatMessage(usagePageMessages.quotaUnknown, {
							agents: formatNames(intl, unknown),
						})}
					</p>
				)}
			</div>
		</section>
	);
}

/** When `window` ends, the nearest being the largest. */
function endOf(window: UsageWindow | null): number | null {
	const span = window?.span ?? null;
	return span === null ? null : -span.to;
}

/**
 * The accounts in `order`. Pressed first, a column of times starts with the nearest, one of names with
 * A, and one of amounts with the most; accounts of which nobody knows it come last either way.
 */
function sortedAccounts(
	accounts: readonly UsageAccount[],
	tokens: ReadonlyMap<string, number>,
	{ by, turned }: Order,
	intl: IntlShape,
): readonly UsageAccount[] {
	const weight = (account: UsageAccount): number | null => {
		switch (by) {
			case 'account':
				return 0;
			case 'long':
				return account.long?.used ?? null;
			case 'long-end':
				return endOf(account.long);
			case 'short':
				return account.short?.used ?? null;
			case 'short-end':
				return endOf(account.short);
			case 'told':
				return account.told;
			case 'tokens':
				return tokens.get(account.key) ?? null;
		}
	};
	const names = new Intl.Collator(intl.locale, { numeric: true });
	const byName = (left: UsageAccount, right: UsageAccount): number =>
		names.compare(
			formatWorkbenchAgentProvider(intl, left.agent),
			formatWorkbenchAgentProvider(intl, right.agent),
		) || names.compare(left.name, right.name);
	const way = turned ? -1 : 1;
	return [...accounts].sort((left, right) => {
		if (by === 'account') return byName(left, right) * way;
		const [first, second] = [weight(left), weight(right)];
		if (first === null || second === null) {
			return Number(first === null) - Number(second === null) || byName(left, right);
		}
		return (second - first) * way || byName(left, right);
	});
}
