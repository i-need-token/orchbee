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
import { LimitLegend } from '../../../limit-legend/LimitLegend';
import { SidebarHoverCard } from '../../../sidebar-hover-card/SidebarHoverCard';
import { useNow } from '../../../workbench-usage-page/hooks/useNow';
import { minuteOnClock } from '../../../workbench-usage-page/model/usage-clock';
import { WorkbenchMachineMarkText } from '../../../workbench-machine-mark-text/WorkbenchMachineMarkText';
import { AccountLimits } from './components/account-limits/AccountLimits';
import { LimitRing } from './components/limit-ring/LimitRing';
import {
	chooseLimitAccount,
	limitAccounts,
	shownLimitAccounts,
	type LimitAccount,
} from './model/limit-accounts';
import { accountName, limitsInWords } from './utils/limit-words';
import styles from './RailLimits.module.css';

interface RailLimitsProps {
	readonly machineMarks: WorkbenchMachineMarks | null;
	readonly view: WorkbenchLimitsView;
}

/** The computer the Session runs on, which goes without its name. */
const HERE = 'local';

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
 * The pointer brings a ring's card, with everything its account may use; a press opens those of all
 * accounts, where the person has the rail show and hide them, and has an Agent say what nobody was
 * told yet.
 */
export function RailLimits({ machineMarks, view }: RailLimitsProps): React.ReactNode {
	const { choice, limits, onChoose, onOpenUsage } = view;
	const intl = useOrchbeeIntl();
	const listReference = React.useRef<HTMLDivElement>(null);
	const gradientPrefix = React.useId();
	const [open, setOpen] = React.useState(false);
	const { asked, machines } = React.useSyncExternalStore(limits.subscribe, limits.getSnapshot);
	const time = useNow(true);
	const now = minuteOnClock(time);
	const accounts = React.useMemo(() => limitAccounts(machines, time), [machines, time]);
	const shown = shownLimitAccounts(accounts, choice);
	if (accounts.length === 0 || choice.off) return null;
	const showAll = (opens: boolean): void => {
		setOpen(opens);
		if (opens) limits.look();
	};
	const markOf = ({ machine }: LimitAccount): WorkbenchMachineMark | undefined =>
		machine === HERE ? undefined : machineMarks?.machines[machine];
	const card = (account: LimitAccount): React.ReactNode => (
		<AccountLimits
			account={account}
			asking={account.keys.map((key) => asked.get(key)).find((state) => state !== undefined)}
			machineMark={markOf(account)}
			now={now}
			shown={shown.includes(account)}
			onAsk={
				account.asks === null
					? undefined
					: () => {
							if (account.asks !== null) limits.ask(account.asks.machine, account.asks.account);
						}
			}
			onShow={() => onChoose(chooseLimitAccount(accounts, choice, account))}
		/>
	);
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
					const [mark, name] = [markOf(account), accountName(account, shown)];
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
			<PopoverContent
				align='end'
				anchor={listReference}
				aria-label={intl.formatMessage(usagePageMessages.quota)}
				className={styles['all']}
				data-slot='workbench-limits'
				side='right'
				sideOffset={LIST_OFFSET}
			>
				<div className={styles['accounts']}>
					{accounts.map((account) => (
						<React.Fragment key={account.keys[0]}>{card(account)}</React.Fragment>
					))}
				</div>
				<div className={styles['foot']}>
					<LimitLegend>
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
					</LimitLegend>
				</div>
			</PopoverContent>
			{/* No card stands over the list of all accounts. */}
			{open ? null : (
				<SidebarHoverCard
					cardOf={({ key }) => {
						const account = accounts.find(({ keys }) => keys[0] === key);
						return account === undefined ? null : (
							<div className={styles['card']}>
								{card(account)}
								<div className={styles['cardFoot']}>
									<LimitLegend>
										{accounts.length === 1 ? null : (
											<button
												className={styles['door']}
												type='button'
												onClick={() => showAll(true)}
											>
												{intl.formatMessage(workbenchMessages.limitsSeeAll, {
													count: accounts.length,
												})}
												<ProductIcon name='chevron-right' />
											</button>
										)}
									</LimitLegend>
								</div>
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
