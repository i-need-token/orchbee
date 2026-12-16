import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import type { ReactNode } from 'react';

import type { FoldedAreaName } from '../../../../utils/describeFoldedArea';
import styles from './FoldedAreaNames.module.css';

/**
 * The names of the Areas a narrow window folded, at the start of the first shown Area's Tab row. A
 * press shows that Area over the layout with the keys, and another press hides it; a press here
 * leaves the keys where they are until then.
 */
export function FoldedAreaNames({
	names,
	onToggle,
}: {
	readonly names: readonly FoldedAreaName[];
	readonly onToggle: (terminalContextId: string) => void;
}): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<div
			aria-label={intl.formatMessage(workbenchMessages.areasFolded)}
			className={styles['names']}
			data-slot='workbench-folded-areas'
			// A press here is the names' own, never the Tab row's, which would take the keys back.
			onPointerDown={(event) => event.stopPropagation()}
			role='group'
		>
			{names.map((name) => (
				<button
					aria-label={
						name.label === null
							? name.title
							: intl.formatMessage(workbenchMessages.areasFoldedName, {
									name: name.title,
									state: name.label,
								})
					}
					aria-pressed={name.shown}
					className={styles['name']}
					data-kind={name.kind ?? undefined}
					key={name.terminalContextId}
					onClick={() => onToggle(name.terminalContextId)}
					onMouseDown={(event) => event.preventDefault()}
					title={name.title}
					type='button'
				>
					{name.mark === null ? null : (
						<span aria-hidden='true' className={styles['mark']}>
							{name.mark}
						</span>
					)}
					<span className={styles['title']}>{name.title}</span>
				</button>
			))}
		</div>
	);
}
