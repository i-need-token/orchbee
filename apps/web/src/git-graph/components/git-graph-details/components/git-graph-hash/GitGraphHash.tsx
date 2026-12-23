import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
} from '@orchbee/ui/components';
import { useEffect, useState, type ReactNode } from 'react';

import { SHORT_COMMIT } from '../../../../utils/short-commit';
import styles from './GitGraphHash.module.css';

interface GitGraphHashProps {
	readonly commit: string;
	readonly onCopy: (commit: string) => Promise<boolean>;
}

/** How long the button says that it copied. */
const COPIED_MS = 1500;

/** A commit's short name, which copies the whole one. */
export function GitGraphHash({ commit, onCopy }: GitGraphHashProps): ReactNode {
	const intl = useOrchbeeIntl();
	/** The commit copied last, while the button says so. */
	const [copied, setCopied] = useState<string | null>(null);
	useEffect(() => {
		if (copied === null) return undefined;
		const timer = setTimeout(() => setCopied(null), COPIED_MS);
		return () => clearTimeout(timer);
	}, [copied]);
	const done = copied === commit;
	const label = intl.formatMessage(done ? gitGraphMessages.copied : gitGraphMessages.copyHash);
	return (
		<Tooltip>
			<TooltipTrigger
				render={
					<Button
						aria-label={label}
						className={styles['root']}
						size='xs'
						variant='ghost'
						onClick={async () => {
							if (await onCopy(commit)) setCopied(commit);
						}}
					/>
				}
			>
				{commit.slice(0, SHORT_COMMIT)}
				<ProductIcon name={done ? 'check' : 'copy'} />
			</TooltipTrigger>
			<TooltipContent>{label}</TooltipContent>
		</Tooltip>
	);
}
