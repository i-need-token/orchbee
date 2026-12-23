import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuRadioGroup,
	DropdownMenuRadioItem,
	DropdownMenuTrigger,
	ProductIcon,
} from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GitCommitSummary } from '../../../../../file-session';
import { SHORT_COMMIT } from '../../../../utils/short-commit';
import styles from './GitGraphParentChoice.module.css';

interface GitGraphParentChoiceProps {
	readonly chosen: string;
	readonly onChoose: (parent: string) => void;
	readonly parents: readonly string[];
	readonly summaryOf: (commit: string) => GitCommitSummary | undefined;
}

/** Which of a merge's parents its changes are told against. */
export function GitGraphParentChoice({
	chosen,
	onChoose,
	parents,
	summaryOf,
}: GitGraphParentChoiceProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<DropdownMenu>
			<DropdownMenuTrigger
				render={
					<Button className={styles['root']} size='xs' variant='ghost'>
						{intl.formatMessage(gitGraphMessages.againstParent, {
							parent: chosen.slice(0, SHORT_COMMIT),
						})}
						<ProductIcon name='chevron-down' />
					</Button>
				}
			/>
			<DropdownMenuContent align='start' className={styles['menu']}>
				<DropdownMenuRadioGroup value={chosen}>
					{parents.map((parent) => (
						<DropdownMenuRadioItem key={parent} value={parent} onClick={() => onChoose(parent)}>
							<span className={styles['hash']}>{parent.slice(0, SHORT_COMMIT)}</span>
							<span className={styles['subject']}>{summaryOf(parent)?.subject}</span>
						</DropdownMenuRadioItem>
					))}
				</DropdownMenuRadioGroup>
			</DropdownMenuContent>
		</DropdownMenu>
	);
}
