import { usagePageMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Popover, PopoverContent, PopoverTrigger, ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { ListHoverTarget } from '../../../../../list-hover';
import { machineColorValue } from '../../../../../machine-color';
import type { WorkbenchLimitsView } from '../../../../types/workbench-limits';
import type {
	WorkbenchMachineMark,
	WorkbenchMachineMarks,
} from '../../../../types/workbench-other-machines';
import type { WorkbenchPlacement } from '../../../../types/workbench-usage';
import { SidebarHoverCard } from '../../../sidebar-hover-card/SidebarHoverCard';
import { useNow } from '../../../workbench-usage-page/hooks/useNow';
import { minuteOnClock } from '../../../workbench-usage-page/model/usage-clock';
import { WorkbenchMachineMarkText } from '../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { AccountLimits } from './components/account-limits/AccountLimits';
import { LimitRing } from './components/limit-ring/LimitRing';
import { LimitsList } from './components/limits-list/LimitsList';
import {
	chooseLimitAccount,
	limitAccounts,
	shownLimitAccounts,
	type LimitAccount,
} from './model/limit-accounts';
import type { AccountView } from './types/account-view';
import { accountName, limitsInWords } from './utils/limit-words';
import styles from './RailLimits.module.css';

interface RailLimitsProps {
	readonly machineMarks: WorkbenchMachineMarks | null;
	readonly view: WorkbenchLimitsView;
}

/** The computer the Session runs on, which goes without its name. */
const HERE = 'local';
/** The first characters a machine no longer saved goes by. */
const SHORT_IDENTITY = 8;

/** A ring that a card stands beside. */
interface LimitsTarget extends ListHoverTarget {
	readonly key: string;
}

function ringAt(list: HTMLElement, node: EventTarget | null): LimitsTarget | null {
	const element = node instanceof Element ? node.closest('[data-limits-account]') : null;
	const key = element?.getAttribute('data-limits-account');
	if (!element || !key || !list.contains(element)) return null;
	return { element, key, kind: 'card' };
}

/** The color of the machine an account is on, which its name has: there is no room for both. */
function colorOf(mark: WorkbenchMachineMark | undefined): string | undefined {
	return mark === undefined || mark.color === null ? undefined : machineColorValue(mark.color);
}

/** How far the list of all accounts stands from the rings, so that it opens where their cards do. */
const LIST_OFFSET = 12;

/**
 * How much of their plans the person's accounts have used, above the rail's doors: a ring for each.
 * The pointer brings a ring's card, with everything its account may use; a press opens the list of all
 * accounts by the machines they are on, short enough for many of them. There the person has the rail
 * show and hide them, and has an Agent say what nobody was told yet.
 */
export function RailLimits({ machineMarks, view }: RailLimitsProps): React.ReactNode {
	const { choice, limits, onChoose, onOpenUsage } = view;
	const intl = useOrchbeeIntl();
	const listReference = React.useRef<HTMLDivElement>(null);
	const allReference = React.useRef<HTMLDivElement>(null);
	const gradientPrefix = React.useId();
	const [open, setOpen] = React.useState(false);
	const { asked, machines } = React.useSyncExternalStore(limits.subscribe, limits.getSnapshot);
	const time = useNow(true);
	const now = minuteOnClock(time);
	const accounts = React.useMemo(
		() => limitAccounts(machines, Object.keys(machineMarks?.machines ?? {}), time),
		[machineMarks, machines, time],
	);
	const shown = shownLimitAccounts(accounts, choice, time);
	if (accounts.length === 0 || choice.off) return null;
	const showAll = (opens: boolean): void => {
		setOpen(opens);
		if (opens) limits.look();
	};
	const markOf = (machine: WorkbenchPlacement): WorkbenchMachineMark | undefined =>
		machine === HERE
			? undefined
			: (machineMarks?.machines[machine] ?? {
					color: null,
					name: machine.slice(0, SHORT_IDENTITY),
				});
	const viewOf = (account: LimitAccount): AccountView => {
		const { asks, keys } = account;
		return {
			account,
			asking: keys.map((key) => asked.get(key)).find((state) => state !== undefined),
			onAsk: asks === null ? undefined : () => limits.ask(asks.machine, asks.account),
			onShow: () => onChoose(chooseLimitAccount(accounts, choice, account, time)),
			shown: shown.includes(account),
		};
	};
	const all = intl.formatMessage(workbenchMessages.limitsAll, { count: accounts.length });
	return (
		<Popover open={open} onOpenChange={showAll}>
			<div
				ref={listReference}
				aria-label={intl.formatMessage(usagePageMessages.quota)}
				className={styles['root']}
				data-slot='workbench-rail-limits'
				role='group'
			>
				{shown.map((account) => {
					const [mark, name] = [markOf(account.machine), accountName(account, shown)];
					return (
						<PopoverTrigger
							key={account.keys[0]}
							render={
								<button
									aria-label={limitsInWords(intl, account, mark?.name)}
									className={styles['tile']}
									data-limits-account={account.keys[0]}
									type='button'
								/>
							}
						>
							<LimitRing now={now} windows={account.parts[0]?.windows ?? []}>
								<AgentProviderIcon
									agents={[account.agent]}
									gradientPrefix={`${gradientPrefix}-${account.agent}`}
								/>
							</LimitRing>
							{name === '' && mark === undefined ? null : (
								<span className={styles['name']}>
									{name === '' && mark !== undefined ? (
										<WorkbenchMachineMarkText folds mark={mark} />
									) : (
										<span
											className={styles['folder']}
											style={{ '--ob-comp-machine-color': colorOf(mark) }}
										>
											{name}
										</span>
									)}
								</span>
							)}
						</PopoverTrigger>
					);
				})}
				{shown.length > 0 ? null : (
					<PopoverTrigger
						render={
							<button
								aria-label={all}
								className={styles['tile']}
								data-empty=''
								title={all}
								type='button'
							/>
						}
					>
						<LimitRing now={now} windows={[]}>
							<ProductIcon name='ellipsis' />
						</LimitRing>
					</PopoverTrigger>
				)}
			</div>
			{/* The list is there to be read, so that it has the focus itself and no tool of its first account. */}
			<PopoverContent
				ref={allReference}
				align='end'
				anchor={listReference}
				aria-label={intl.formatMessage(usagePageMessages.quota)}
				className={styles['all']}
				data-slot='workbench-limits'
				initialFocus={allReference}
				side='right'
				sideOffset={LIST_OFFSET}
			>
				<LimitsList markOf={markOf} now={now} views={accounts.map(viewOf)} />
				<div className={styles['foot']}>
					<button
						className={styles['door']}
						type='button'
						onClick={() => {
							setOpen(false);
							onOpenUsage();
						}}
					>
						{intl.formatMessage(workbenchMessages.limitsOpenUsage)}
						<ProductIcon name='chevron-right' />
					</button>
				</div>
			</PopoverContent>
			{/* No card stands over the list of all accounts. */}
			{open ? null : (
				<SidebarHoverCard
					cardOf={({ key }) => {
						const account = accounts.find(({ keys }) => keys[0] === key);
						return account === undefined ? null : (
							<div className={styles['card']}>
								<AccountLimits
									machineMark={markOf(account.machine)}
									now={now}
									view={viewOf(account)}
								/>
								{accounts.length === 1 ? null : (
									<button className={styles['door']} type='button' onClick={() => showAll(true)}>
										{intl.formatMessage(workbenchMessages.limitsSeeAll, { count: accounts.length })}
										<ProductIcon name='chevron-right' />
									</button>
								)}
							</div>
						);
					}}
					column='[data-slot="workbench-rail"]'
					listReference={listReference}
					targetAt={ringAt}
				/>
			)}
		</Popover>
	);
}
