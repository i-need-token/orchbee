import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ProductIcon } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GraphScope } from '../../../../model/graph-view-options';
import type { GraphReferences } from '../../../../model/graphReferences';
import { REFERENCE_ICONS } from '../../../../utils/reference-icons';
import styles from './GitGraphScope.module.css';

interface GitGraphScopeProps {
	readonly onChange: (scope: GraphScope) => void;
	readonly references: GraphReferences;
	readonly scope: GraphScope;
}

/**
 * Whose history shows: every branch's, only the one's checked out, or that of the branches picked out in
 * the list. It names the branch checked out, so it says where the person is as well.
 */
export function GitGraphScope({
	onChange,
	references: { byName, current },
	scope,
}: GitGraphScopeProps): ReactNode {
	const intl = useOrchbeeIntl();
	const picked = scope.kind === 'refs' ? scope.refs : [];
	const [first] = picked;
	const single = picked.length === 1 && first !== undefined ? byName.get(first) : undefined;
	return (
		<div
			aria-label={intl.formatMessage(gitGraphMessages.scopeName)}
			className={styles['root']}
			role='group'
		>
			<button
				aria-pressed={scope.kind === 'all'}
				className={styles['choice']}
				type='button'
				onClick={() => onChange({ kind: 'all' })}
			>
				{intl.formatMessage(gitGraphMessages.scopeAll)}
			</button>
			<button
				aria-label={
					current === null
						? undefined
						: intl.formatMessage(gitGraphMessages.scopeCurrent, { branch: current.short })
				}
				aria-pressed={scope.kind === 'current'}
				className={styles['choice']}
				type='button'
				onClick={() => onChange({ kind: 'current' })}
			>
				<ProductIcon name={current === null ? 'git-commit' : 'git-branch'} />
				<span className={styles['name']}>
					{current?.short ?? intl.formatMessage(gitGraphMessages.scopeHead)}
				</span>
			</button>
			{picked.length === 0 ? null : (
				<span className={styles['picked']}>
					<ProductIcon name={single === undefined ? 'filter' : REFERENCE_ICONS[single.kind]} />
					<span className={styles['name']}>
						{single?.short ??
							intl.formatMessage(gitGraphMessages.scopeSome, { count: picked.length })}
					</span>
					<button
						aria-label={intl.formatMessage(gitGraphMessages.scopeEnd)}
						className={styles['end']}
						type='button'
						onClick={() => onChange({ kind: 'all' })}
					>
						<ProductIcon name='close' />
					</button>
				</span>
			)}
		</div>
	);
}
