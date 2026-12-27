import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { GraphColor } from '../../../../graph/graph-colors';
import type { GraphLabel } from '../../../../model/graphReferences';
import { REFERENCE_ICONS } from '../../../../utils/reference-icons';
import { GitGraphName } from '../../../git-graph-name/GitGraphName';
import styles from './GitGraphLabel.module.css';

interface GitGraphLabelProps {
	readonly color: GraphColor;
	/** Whether its whole name is longer than the row has room for, which a tooltip then shows. */
	readonly cut: boolean;
	/** What on its row takes the drag above it, as the row names it; null while nothing does. */
	readonly drop: string | null;
	readonly label: GraphLabel;
}

/**
 * What a label shows before its name: the mark of what is checked out, or what tells its kind, at
 * the small icon size, which leaves the icon room inside the pill.
 */
function LabelIcon({
	current,
	kind,
}: {
	readonly current: boolean;
	readonly kind: GraphLabel['reference']['kind'];
}): ReactNode {
	return <ProductIcon name={current ? 'target' : REFERENCE_ICONS[kind]} size='disclosure' />;
}

/**
 * A branch or tag as its commit's row shows it, with the remotes that have the branch there too. A
 * remote's name stands for its own remote branch: a menu, a double click, a drag and a drop there are
 * that branch's, as they are the label's own everywhere else on it.
 */
export function GitGraphLabel({ color, cut, drop, label }: GitGraphLabelProps): ReactNode {
	const { current, reference, remotes } = label;
	const { kind, name, short } = reference;
	const shown = (
		<span
			className={styles['root']}
			data-color={color}
			data-current={current ? '' : undefined}
			data-drop-target={drop === name ? '' : undefined}
			data-reference={name}
		>
			<span className={styles['icon']}>
				<LabelIcon current={current} kind={kind} />
			</span>
			<span className={styles['name']}>
				<GitGraphName name={short} short={cut} />
			</span>
			{remotes.map(({ name: remoteName, remote }) => (
				<span
					className={styles['remote']}
					data-drop-target={drop === remoteName ? '' : undefined}
					data-reference={remoteName}
					key={remoteName}
				>
					{remote}
				</span>
			))}
		</span>
	);
	if (!cut) return shown;
	return (
		<Tooltip>
			<TooltipTrigger render={shown} />
			<TooltipContent>{short}</TooltipContent>
		</Tooltip>
	);
}
