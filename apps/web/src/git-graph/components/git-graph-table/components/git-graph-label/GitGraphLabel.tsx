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
	/** Whether what is dragged now would be dropped on it. */
	readonly dropTarget: boolean;
	readonly label: GraphLabel;
}

/**
 * What a label shows before its name: the mark of what is checked out, or what tells its kind. A
 * branch's icon is drawn smaller than the others, as the product's other history draws it.
 */
function LabelIcon({
	current,
	kind,
}: {
	readonly current: boolean;
	readonly kind: GraphLabel['reference']['kind'];
}): ReactNode {
	if (current) return <ProductIcon name='target' />;
	if (kind === 'branch') return <ProductIcon name={REFERENCE_ICONS[kind]} size='disclosure' />;
	return <ProductIcon name={REFERENCE_ICONS[kind]} />;
}

/** A branch or tag as its commit's row shows it, with the remotes that have the branch there too. */
export function GitGraphLabel({ color, cut, dropTarget, label }: GitGraphLabelProps): ReactNode {
	const { current, reference, remotes } = label;
	const { kind, name, short } = reference;
	const shown = (
		<span
			className={styles['root']}
			data-color={color}
			data-current={current ? '' : undefined}
			data-drop-target={dropTarget ? '' : undefined}
			data-reference={name}
		>
			<span className={styles['icon']}>
				<LabelIcon current={current} kind={kind} />
			</span>
			<span className={styles['name']}>
				<GitGraphName name={short} short={cut} />
			</span>
			{remotes.map(({ name: remoteName, remote }) => (
				<span className={styles['remote']} key={remoteName}>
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
