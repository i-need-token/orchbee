import { gitGraphOperationsMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { Button } from '@orchbee/ui/components';
import { useLayoutEffect, useRef, type ReactNode } from 'react';

import type { GitGraphCommands } from '../../operations/GitGraphCommands';
import type { GraphOperation } from '../../operations/GraphOperations';
import styles from './GitGraphBanner.module.css';

interface GitGraphBannerProps {
	readonly commands: Pick<GitGraphCommands, 'abort' | 'continue' | 'openConflicts' | 'skip'>;
	/** Takes the keys as the banner goes with them. */
	readonly onLeave: () => void;
	readonly operation: GraphOperation;
}

const messages = gitGraphOperationsMessages;

/** The operation Git stopped half-way in: what it is, what it waits for, and the ways out of it. */
export function GitGraphBanner({
	commands,
	onLeave,
	operation: { busy, conflicts, skips, title },
}: GitGraphBannerProps): ReactNode {
	const intl = useOrchbeeIntl();
	const root = useRef<HTMLDivElement>(null);
	const stopped = conflicts > 0;
	useLayoutEffect(() => {
		const banner = root.current;
		return () => {
			if (banner?.contains(document.activeElement) === true) onLeave();
		};
	}, [onLeave]);
	return (
		<div className={styles['root']} data-slot='git-graph-banner' ref={root}>
			<div className={styles['words']} role='status'>
				<span className={styles['title']}>{title}</span>
				<span className={styles['state']}>
					{stopped
						? intl.formatMessage(messages.bannerConflicts, { count: conflicts })
						: intl.formatMessage(messages.bannerReady)}
				</span>
			</div>
			<div className={styles['acts']}>
				{stopped ? (
					<Button className={styles['act']} size='sm' onClick={() => commands.openConflicts()}>
						{intl.formatMessage(messages.bannerOpen)}
					</Button>
				) : null}
				<Button
					className={styles['act']}
					disabled={busy}
					focusableWhenDisabled
					size='sm'
					variant={stopped ? 'outline' : 'default'}
					onClick={() => commands.continue()}
				>
					{intl.formatMessage(messages.bannerContinue)}
				</Button>
				{skips ? (
					<Button
						className={styles['act']}
						disabled={busy}
						focusableWhenDisabled
						size='sm'
						variant='outline'
						onClick={() => commands.skip()}
					>
						{intl.formatMessage(messages.bannerSkip)}
					</Button>
				) : null}
				<Button
					className={styles['act']}
					disabled={busy}
					focusableWhenDisabled
					size='sm'
					variant='outline'
					onClick={() => commands.abort()}
				>
					{intl.formatMessage(messages.bannerAbort)}
				</Button>
			</div>
		</div>
	);
}
