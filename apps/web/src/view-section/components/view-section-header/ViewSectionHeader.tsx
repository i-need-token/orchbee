import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import styles from './ViewSectionHeader.module.css';

/** What collapses a section to its header and expands it again. */
export interface ViewSectionDisclosure {
	readonly collapsed: boolean;
	readonly onToggle: () => void;
}

interface ViewSectionHeaderProps {
	/** The section's title Actions, which show while the pointer or focus is in the expanded section. */
	readonly children?: ReactNode;
	/** What the section shows now, beside its title, such as the file a timeline is of. */
	readonly description?: string | undefined;
	/** Without one the section never collapses, as VS Code's only view of a container does not. */
	readonly disclosure: ViewSectionDisclosure | null;
	/** The header's accessible name. */
	readonly label: string;
	readonly title: string;
	/** What the title stands for in full, such as the path of a folder it names. */
	readonly tooltip?: string | undefined;
}

/**
 * VS Code's 22px pane header: a disclosure that collapses the section to this header, its title and
 * description, and its title Actions. The section around it carries `data-view-section`.
 */
export function ViewSectionHeader({
	children,
	description,
	disclosure,
	label,
	title,
	tooltip,
}: ViewSectionHeaderProps): ReactNode {
	const collapsed = disclosure?.collapsed === true;
	const content = (
		<>
			{disclosure === null ? null : (
				<ProductIcon name={collapsed ? 'chevron-right' : 'chevron-down'} size='disclosure' />
			)}
			<span className={styles['title']}>{title}</span>
			{description === undefined ? null : (
				<span className={styles['description']}>{description}</span>
			)}
		</>
	);
	const name =
		disclosure === null ? (
			<h2 aria-label={label} className={styles['name']}>
				{content}
			</h2>
		) : (
			<button
				aria-expanded={!collapsed}
				aria-label={label}
				className={styles['name']}
				data-disclosure=''
				type='button'
				onClick={disclosure.onToggle}
			>
				{content}
			</button>
		);
	const named =
		tooltip === undefined ? (
			name
		) : (
			<Tooltip>
				<TooltipTrigger render={name} />
				<TooltipContent align='start' side='bottom'>
					{tooltip}
				</TooltipContent>
			</Tooltip>
		);
	return (
		<div className={styles['root']} data-slot='view-section-header'>
			{disclosure === null ? named : <h2 className={styles['heading']}>{named}</h2>}
			{collapsed ? null : <div className={styles['tools']}>{children}</div>}
		</div>
	);
}
