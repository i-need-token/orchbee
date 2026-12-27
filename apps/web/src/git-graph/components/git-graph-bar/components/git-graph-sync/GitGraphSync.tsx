import { gitGraphMessages, sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GitRepositorySummary } from '../../../../../file-session';
import styles from './GitGraphSync.module.css';

interface GitGraphSyncProps {
	/** Whether Git can do anything in the repository now. */
	readonly live: boolean;
	readonly onFetch: () => void;
	readonly onPull: () => void;
	readonly onPush: () => void;
	/** How many remotes the repository has; Fetch gets what is new from every one of them. */
	readonly remotes: number;
	readonly summary: GitRepositorySummary | null;
	/** Whether the buttons have room for their names. */
	readonly wide: boolean;
}

interface SyncButton {
	readonly busy: boolean;
	/** How many commits it moves. */
	readonly count: number;
	readonly disabled: boolean;
	readonly icon: ProductIconName;
	readonly id: 'fetch' | 'pull' | 'push';
	/** What it does, in full. */
	readonly label: string;
	readonly name: string;
	readonly run: () => void;
	/** Whether its tooltip tells what its name leaves out, and so shows beside the name too. */
	readonly tells?: boolean;
}

/** Fetch, pull and push of the branch checked out, with how many commits wait either way. */
export function GitGraphSync({
	live,
	onFetch,
	onPull,
	onPush,
	remotes,
	summary,
	wide,
}: GitGraphSyncProps): ReactNode {
	const intl = useOrchbeeIntl();
	const { busy = null, head, upstream = null } = summary ?? {};
	const { ahead, behind } = upstream ?? { ahead: 0, behind: 0 };
	const onBranch = head !== undefined && head.branch !== null && !head.unborn;
	const name = (message: typeof gitGraphMessages.fetch): string => intl.formatMessage(message);
	const publish = onBranch && upstream === null;
	const waits = !live || busy !== null;
	const fromAll = remotes > 1;
	const buttons: readonly SyncButton[] = [
		{
			busy: busy === 'fetch',
			count: 0,
			disabled: summary === null || waits,
			icon: 'git-fetch',
			id: 'fetch',
			label: fromAll
				? intl.formatMessage(sourceControlMessages.fetchAll)
				: name(gitGraphMessages.fetch),
			name: name(gitGraphMessages.fetch),
			run: onFetch,
			tells: fromAll,
		},
		{
			busy: busy === 'pull' || busy === 'sync',
			count: behind,
			disabled: upstream === null || waits,
			icon: 'repo-pull',
			id: 'pull',
			label:
				behind === 0
					? name(gitGraphMessages.pull)
					: intl.formatMessage(gitGraphMessages.pullCount, { count: behind }),
			name: name(gitGraphMessages.pull),
			run: onPull,
		},
		{
			busy: busy === 'push',
			count: ahead,
			disabled: !onBranch || waits,
			icon: publish ? 'cloud-upload' : 'repo-push',
			id: 'push',
			label:
				ahead === 0
					? name(publish ? gitGraphMessages.publish : gitGraphMessages.push)
					: intl.formatMessage(gitGraphMessages.pushCount, { count: ahead }),
			name: name(publish ? gitGraphMessages.publish : gitGraphMessages.push),
			run: onPush,
		},
	];
	return (
		<div className={styles['root']}>
			{buttons.map(({ busy: runs, count, disabled, icon, id, label, name: text, run, tells }) => (
				<Tooltip disabled={wide && tells !== true} key={id}>
					<TooltipTrigger
						render={
							<Button
								aria-label={label}
								className={styles['button']}
								data-named={wide ? '' : undefined}
								disabled={disabled}
								size={wide || count > 0 ? 'xs' : 'icon-xs'}
								variant='ghost'
								onClick={run}
							/>
						}
					>
						<ProductIcon name={runs ? 'loading' : icon} />
						{wide ? text : null}
						{count > 0 ? <span className={styles['count']}>{intl.formatNumber(count)}</span> : null}
					</TooltipTrigger>
					<TooltipContent>{label}</TooltipContent>
				</Tooltip>
			))}
		</div>
	);
}
