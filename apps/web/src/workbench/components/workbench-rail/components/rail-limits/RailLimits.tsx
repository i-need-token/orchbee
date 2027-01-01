import { useMemoizedFn } from '@orchbee/foundation/react';
import { usagePageMessages, useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Popover, PopoverContent, PopoverTrigger, ProductIcon } from '@orchbee/ui/components';
import * as React from 'react';

import { AgentProviderIcon } from '../../../../../agent-provider-icon';
import type { ListHoverTarget } from '../../../../../list-hover';
import { UNTOLD_LIMITS_KEY } from '../../../../../workbench-layout-storage';
import type { WorkbenchLimitsView } from '../../../../types/workbench-limits';
import type {
	WorkbenchMachineMark,
	WorkbenchMachineMarks,
} from '../../../../types/workbench-other-machines';
import type { WorkbenchPlacement } from '../../../../types/workbench-usage';
import { SidebarHoverCard } from '../../../sidebar-hover-card/SidebarHoverCard';
import { useNow } from '../../../workbench-usage-page/hooks/useNow';
import type { AskableAccount } from '../../../workbench-usage-page/model/account-lines';
import { minuteOnClock } from '../../../workbench-usage-page/model/usage-clock';
import { AccountLimits } from './components/account-limits/AccountLimits';
import { LimitRing } from './components/limit-ring/LimitRing';
import { LimitsList } from './components/limits-list/LimitsList';
import { RingGroup } from './components/ring-group/RingGroup';
import { UntoldCard } from './components/untold-card/UntoldCard';
import {
	answeredLimitAccount,
	chooseLimitAccount,
	chooseUntoldRing,
	isUntold,
	limitAccounts,
	moveRailLimit,
	railLimits,
	shownLimitAccounts,
	type LimitAccount,
} from './model/limit-accounts';
import type { AccountView } from './types/account-view';
import { limitsInWords, untoldInWords } from './utils/ring-words';
import styles from './RailLimits.module.css';

interface RailLimitsProps {
	readonly machineMarks: WorkbenchMachineMarks | null;
	/** The key that moves a ring with the arrows, as it moves a row of the Sidebar. */
	readonly reorderModifier: 'ctrl' | 'meta';
	readonly view: WorkbenchLimitsView;
}

/** The computer the Session runs on, which goes without its name. */
const HERE = 'local';
/** The first characters a machine no longer saved goes by. */
const SHORT_IDENTITY = 8;
/** What a ring goes by in the page. */
const RING = 'data-limits-ring';

/** A ring that a card stands beside. */
interface LimitsTarget extends ListHoverTarget {
	readonly key: string;
}

function ringAt(list: HTMLElement, node: EventTarget | null): LimitsTarget | null {
	const element = node instanceof Element ? node.closest(`[${RING}]`) : null;
	const key = element?.getAttribute(RING);
	if (!element || !key || !list.contains(element)) return null;
	return { element, key, kind: 'card' };
}

/** How far the list of all accounts stands from the rings, so that it opens where their cards do. */
const LIST_OFFSET = 12;

/**
 * How much of their plans the person's accounts have used, above the rail's gear: a ring for each and
 * no word under it, however many accounts one Agent has, in the order the person drags them to. The
 * accounts nobody was told of share one blank ring, from whose card each can be asked. The pointer
 * brings a ring's card, with whose it is and everything that account may use; a press opens the list
 * of all accounts by the machines they are on, short enough for many of them. There the person has the
 * rail show and hide them, the blank ring included.
 */
export function RailLimits({
	machineMarks,
	reorderModifier,
	view,
}: RailLimitsProps): React.ReactNode {
	const { choice, limits, onChoose, onOpenUsage } = view;
	const intl = useOrchbeeIntl();
	const listReference = React.useRef<HTMLDivElement>(null);
	const allReference = React.useRef<HTMLDivElement>(null);
	/** What had the keys as the list of all accounts opened. */
	const keysReference = React.useRef<Element | null>(null);
	const gradientPrefix = React.useId();
	/** Where the list of all accounts opened; null while it is closed. */
	const [open, setOpen] = React.useState<'start' | 'untold' | null>(null);
	/** Whether the card of the blank ring shows, which stays beside it until it closes. */
	const [untoldOpen, setUntoldOpen] = React.useState(false);
	const { asked, machines } = React.useSyncExternalStore(limits.subscribe, limits.getSnapshot);
	const time = useNow(true);
	const now = minuteOnClock(time);
	const accounts = React.useMemo(
		() => limitAccounts(machines, Object.keys(machineMarks?.machines ?? {}), choice.order, time),
		[choice.order, machineMarks, machines, time],
	);
	const onAnswered = useMemoizedFn((account: LimitAccount): void =>
		onChoose(answeredLimitAccount(accounts, choice, account, time)),
	);
	if (accounts.length === 0 || choice.off) return null;
	const shown = shownLimitAccounts(accounts, choice, time);
	const untold = accounts.filter(isUntold);
	const withoutRing = untold.some((account) => !shown.includes(account));
	const gathers = !choice.hidden.includes(UNTOLD_LIMITS_KEY);
	const rings = railLimits(shown, gathers && (withoutRing || untoldOpen), choice.order);
	const showAll = (at: 'start' | 'untold'): void => {
		if (open === null) keysReference.current = document.activeElement;
		setOpen(at);
		limits.look();
	};
	const ask = async (account: LimitAccount, asks: AskableAccount): Promise<void> => {
		if ((await limits.ask(asks.machine, asks.account)) && isUntold(account)) onAnswered(account);
	};
	const markOf = (machine: WorkbenchPlacement): WorkbenchMachineMark | undefined =>
		machine === HERE
			? undefined
			: (machineMarks?.machines[machine] ?? {
					color: null,
					name: machine.slice(0, SHORT_IDENTITY),
				});
	const viewOf = (account: LimitAccount): AccountView => {
		const { agent, asks, keys, machine } = account;
		return {
			account,
			alone: accounts.every(
				(each) => each === account || each.agent !== agent || each.machine !== machine,
			),
			asking: keys.map((key) => asked.get(key)).find((state) => state !== undefined),
			onAsk: asks === null ? undefined : () => void ask(account, asks),
			onShow: () => onChoose(chooseLimitAccount(accounts, choice, account, time)),
			shown: shown.includes(account),
		};
	};
	const showUntold = (): void => onChoose(chooseUntoldRing(choice));
	const cardOf = ({ key }: LimitsTarget): React.ReactNode => {
		const account = accounts.find(({ keys }) => keys[0] === key);
		if (account !== undefined) {
			return (
				<AccountLimits machineMark={markOf(account.machine)} now={now} view={viewOf(account)} />
			);
		}
		return key === UNTOLD_LIMITS_KEY ? (
			<UntoldCard
				markOf={markOf}
				now={now}
				views={accounts.map(viewOf)}
				onOpen={setUntoldOpen}
				onShow={showUntold}
			/>
		) : null;
	};
	const quota = intl.formatMessage(usagePageMessages.quota);
	const all = intl.formatMessage(workbenchMessages.limitsAll, { count: accounts.length });
	return (
		<Popover
			open={open !== null}
			onOpenChange={(opens, { trigger }) => {
				if (!opens) setOpen(null);
				else showAll(trigger?.getAttribute(RING) === UNTOLD_LIMITS_KEY ? 'untold' : 'start');
			}}
		>
			<RingGroup
				ref={listReference}
				keys={rings.flatMap(({ keys: [key = ''] }) => key)}
				label={quota}
				reorderModifier={reorderModifier}
				onMove={(key, before) => onChoose(moveRailLimit(accounts, choice, rings, key, before))}
			>
				{rings.map(({ account, keys: [key] }) => (
					<PopoverTrigger
						key={key}
						render={
							<button
								aria-label={
									account === null
										? untoldInWords(intl, untold)
										: limitsInWords(intl, account, markOf(account.machine)?.name)
								}
								className={styles['tile']}
								data-empty={account === null || undefined}
								data-limits-ring={key}
								type='button'
							/>
						}
					>
						<LimitRing now={now} windows={account?.parts[0]?.windows ?? []}>
							{account === null ? (
								<ProductIcon name='agent' />
							) : (
								<AgentProviderIcon
									agents={[account.agent]}
									gradientPrefix={`${gradientPrefix}-${account.agent}`}
								/>
							)}
						</LimitRing>
					</PopoverTrigger>
				))}
				{rings.length > 0 ? null : (
					<PopoverTrigger
						render={
							<button
								aria-label={all}
								className={styles['tile']}
								data-empty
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
			</RingGroup>
			{/* The list is there to be read, so that it has the focus itself and no tool of its first account. */}
			<PopoverContent
				ref={allReference}
				align='end'
				anchor={listReference}
				aria-label={quota}
				className={styles['all']}
				data-slot='workbench-limits'
				finalFocus={() => {
					const { current: before } = keysReference;
					return before instanceof HTMLElement && before.isConnected ? before : true;
				}}
				initialFocus={allReference}
				side='right'
				sideOffset={LIST_OFFSET}
			>
				<LimitsList
					markOf={markOf}
					now={now}
					startsUntold={open === 'untold'}
					untoldShown={gathers}
					views={accounts.map(viewOf)}
					onShowUntold={withoutRing ? showUntold : undefined}
				/>
				<div className={styles['foot']}>
					<button
						className={styles['door']}
						type='button'
						onClick={() => {
							setOpen(null);
							onOpenUsage();
						}}
					>
						{intl.formatMessage(workbenchMessages.limitsOpenUsage)}
						<ProductIcon name='chevron-right' />
					</button>
				</div>
			</PopoverContent>
			{/* No card stands over the list of all accounts. */}
			{open !== null ? null : (
				<SidebarHoverCard
					cardOf={(target) => {
						const card = cardOf(target);
						// The list has nothing else to say where the card names every account.
						const isAll =
							target.key === UNTOLD_LIMITS_KEY
								? untold.length === accounts.length
								: accounts.length === 1;
						return card === null ? null : (
							<div className={styles['card']}>
								{card}
								{isAll ? null : (
									<button className={styles['door']} type='button' onClick={() => showAll('start')}>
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
