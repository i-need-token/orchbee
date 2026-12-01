import { sourceControlMessages, useOrchbeeIntl, type IntlShape } from '@orchbee/i18n';
import {
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ScmCheckoutItem, ScmSyncItem } from '../../model/scm-repository-row';
import { scmSyncLabelText } from '../../utils/scmSyncLabelText';
import { scmSyncTooltipText } from '../../utils/scmSyncTooltipText';
import styles from './ScmRepositoryRow.module.css';

interface ScmRepositoryRowProps {
	readonly checkout: ScmCheckoutItem;
	/** Disambiguates repositories that share a name. */
	readonly description: string | null;
	/** What the repository is, and whether Changes shows it among several. */
	readonly icon: ProductIconName;
	readonly name: string;
	/** Runs the checkout item's action, Checkout to; null where the machine offers none. */
	readonly onCheckout: (() => void) | null;
	/** Runs the sync item's action: Sync Changes, or Publish Branch for a branch without upstream. */
	readonly onSync: ((action: 'publish' | 'sync') => void) | null;
	readonly path: string;
	readonly sync: ScmSyncItem | null;
}

function checkoutTooltip(intl: IntlShape, checkout: ScmCheckoutItem, offered: boolean): string {
	const head = checkout.rebasing
		? intl.formatMessage(sourceControlMessages.checkoutRebasing, { head: checkout.label })
		: checkout.label;
	switch (checkout.activity) {
		case 'checkout':
			return intl.formatMessage(sourceControlMessages.checkoutRunning, { head });
		case 'commit':
			return intl.formatMessage(sourceControlMessages.checkoutCommitting, { head });
		case 'sync':
			return intl.formatMessage(sourceControlMessages.checkoutSyncing, { head });
		case 'none':
			return offered ? intl.formatMessage(sourceControlMessages.checkoutTooltip, { head }) : head;
	}
}

interface ScmRepositoryItemProps {
	/** Whether a change that runs in the repository holds the item's action back. */
	readonly disabled: boolean;
	readonly icon: ProductIconName | null;
	readonly label: string | null;
	/** What a press runs; null for an item that only shows. */
	readonly onPress: (() => void) | null;
	readonly spinning: boolean;
	readonly tooltip: string | null;
}

/**
 * One of the row's status items, VS Code's status bar commands drawn as row Actions. A click leaves
 * focus where it was, as on a row's other Actions, and an item keeps the focus it holds while the
 * change it started runs.
 */
function ScmRepositoryItem({
	disabled,
	icon,
	label,
	onPress,
	spinning,
	tooltip,
}: ScmRepositoryItemProps): ReactNode {
	const content = (
		<>
			{icon === null ? null : (
				<span className={styles['icon']} data-spinning={spinning ? '' : undefined}>
					<ProductIcon name={icon} size='section-action' />
				</span>
			)}
			{label === null ? null : <span className={styles['label']}>{label}</span>}
		</>
	);
	const item =
		onPress === null ? (
			<span aria-label={tooltip ?? label ?? undefined} className={styles['item']} role='img'>
				{content}
			</span>
		) : (
			<button
				aria-disabled={disabled ? true : undefined}
				aria-label={tooltip ?? label ?? undefined}
				className={styles['item']}
				type='button'
				onClick={disabled ? undefined : onPress}
				onMouseDown={(event) => event.preventDefault()}
			>
				{content}
			</button>
		);
	if (tooltip === null) return item;
	return (
		<Tooltip>
			<TooltipTrigger render={item} />
			<TooltipContent className={styles['tooltip']} side='bottom'>
				{tooltip}
			</TooltipContent>
		</Tooltip>
	);
}

/**
 * VS Code's repository row: the repository's icon and name, described when another shares it, then
 * its checkout and sync items, which show the branch with its marks and the commits to pull and push.
 */
export function ScmRepositoryRow({
	checkout,
	description,
	icon,
	name,
	onCheckout,
	onSync,
	path,
	sync,
}: ScmRepositoryRowProps): ReactNode {
	const intl = useOrchbeeIntl();
	const busy = checkout.activity !== 'none';
	const syncAction = sync?.action ?? null;
	return (
		<span
			className={styles['root']}
			data-tree-hover={intl.formatMessage(sourceControlMessages.repositoryTitle, { path })}
		>
			<span className={styles['repo']}>
				<ProductIcon name={icon} size='section-action' />
			</span>
			<span className={styles['name']}>{name}</span>
			{description === null ? null : <span className={styles['description']}>{description}</span>}
			<span className={styles['items']}>
				<ScmRepositoryItem
					disabled={busy}
					icon={checkout.icon}
					label={checkout.label}
					spinning={checkout.icon === 'loading'}
					tooltip={checkoutTooltip(intl, checkout, onCheckout !== null)}
					onPress={onCheckout}
				/>
				{sync === null ? null : (
					<ScmRepositoryItem
						disabled={syncAction === null}
						icon={sync.icon === 'syncing' ? 'sync' : sync.icon}
						label={scmSyncLabelText(intl, sync.label)}
						spinning={sync.icon === 'syncing'}
						tooltip={scmSyncTooltipText(intl, sync.tooltip)}
						onPress={
							onSync === null || (syncAction === null && !busy)
								? null
								: () => {
										if (syncAction !== null) onSync(syncAction);
									}
						}
					/>
				)}
			</span>
		</span>
	);
}
