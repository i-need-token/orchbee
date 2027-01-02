import {
	processesPageMessages,
	usagePageMessages,
	useOrchbeeIntl,
	workbenchMessages,
} from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import * as React from 'react';

import type { WorkbenchProcessesView } from '../../types/workbench-processes';
import type { WorkbenchProcessesPageHost } from '../../types/workbench-processes-page';
import type { WorkbenchUsagePageHost } from '../../types/workbench-usage-page';
import type { WorkspacePageKind } from '../../workspace-pages/findWorkspacePage';
import { ProcessesPagePlace } from '../processes-page-place/ProcessesPagePlace';
import { UsagePagePlace } from '../usage-page-place/UsagePagePlace';
import styles from './WorkbenchWindowPage.module.css';

interface WorkbenchWindowPageProps {
	readonly kind: WorkspacePageKind;
	/** Null where the Session lists no processes. */
	readonly processes: WorkbenchProcessesPageHost | null;
	/** Null where the Session has no usage page. */
	readonly usage: WorkbenchUsagePageHost | null;
	readonly onClose: () => void;
}

/** What names each page in this window, whose Session holds no content for it. */
const CONTENT_IDS = { processes: 'window-processes', usage: 'window-usage' } as const;

/**
 * Usage or Ports & Processes in a window that shows no Workspace, whose floating window would hold the
 * page: this window's alone, in the place of what an empty window shows, with the title and the Close
 * of a Panel. It goes as the person closes it or opens a Workspace.
 */
export function WorkbenchWindowPage({
	kind,
	processes,
	usage,
	onClose,
}: WorkbenchWindowPageProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const [view, setView] = React.useState<WorkbenchProcessesView>('ports');
	// No other window shows this page, so its category is this one's to turn.
	const processesHost = React.useMemo(
		() =>
			processes === null
				? null
				: {
						...processes,
						commands: {
							...processes.commands,
							turn: (_contentId: string, next: WorkbenchProcessesView) => setView(next),
						},
					},
		[processes],
	);
	const title = intl.formatMessage(
		kind === 'usage' ? usagePageMessages.title : processesPageMessages.title,
	);
	const close = intl.formatMessage(workbenchMessages.panelClose);
	return (
		<section aria-label={title} className={styles['root']} data-slot='workbench-window-page'>
			<header className={styles['header']}>
				<div className={styles['titleGroup']}>
					<span className={styles['kindIcon']}>
						<ProductIcon name={kind === 'usage' ? 'graph' : 'plug'} />
					</span>
					<div className={styles['title']}>{title}</div>
				</div>
				<Tooltip>
					<TooltipTrigger
						render={
							<Button
								aria-label={close}
								className={styles['close']}
								size='icon-xs'
								variant='ghost'
								onClick={onClose}
							/>
						}
					>
						<ProductIcon name='close' />
					</TooltipTrigger>
					<TooltipContent side='bottom'>{close}</TooltipContent>
				</Tooltip>
			</header>
			<div className={styles['body']}>
				{kind === 'processes' ? (
					<ProcessesPagePlace
						autoFocus
						contentId={CONTENT_IDS.processes}
						host={processesHost}
						shown
						view={view}
					/>
				) : null}
				{kind === 'usage' && usage !== null ? (
					<UsagePagePlace autoFocus contentId={CONTENT_IDS.usage} host={usage} shown />
				) : null}
			</div>
		</section>
	);
}
