import { ProductIcon, Tooltip, TooltipContent, TooltipTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import type { ViewSectionViews } from '../../view-section-views';
import { ViewSectionTitleMenu } from '../view-section-title-menu/ViewSectionTitleMenu';
import styles from './ViewSectionHeader.module.css';

/** What collapses a section to its header and expands it again. */
export interface ViewSectionDisclosure {
	readonly collapsed: boolean;
	readonly onToggle: () => void;
}

/** What a section says of itself beside its title, such as that what it shows is out of date. */
export interface ViewSectionBadge {
	/** What the badge means, its tooltip. */
	readonly hint: string;
	readonly label: string;
	/** What a badge that is a button does, with the name it has as one. */
	readonly press?: { readonly label: string; readonly run: () => void } | undefined;
}

interface ViewSectionHeaderProps {
	readonly badge?: ViewSectionBadge | undefined;
	/** The section's title Actions, which show while the pointer or focus is in the expanded section. */
	readonly children?: ReactNode;
	/** What the section shows now, beside its title, such as the file a timeline is of. */
	readonly description?: string | undefined;
	/** Without one the section never collapses, as VS Code's only view of a container does not. */
	readonly disclosure: ViewSectionDisclosure | null;
	/** The header's accessible name. */
	readonly label: string;
	readonly title: string;
	/** Whether the title Actions show all the while the section is expanded. */
	readonly toolsStay?: boolean | undefined;
	/** What the title stands for in full, such as the path of a folder it names. */
	readonly tooltip?: string | undefined;
	/** The views that the header's menu shows and hides; without them it has no menu. */
	readonly views?: ViewSectionViews | undefined;
}

/**
 * VS Code's 22px pane header: a disclosure that collapses the section to this header, its title and
 * description, and its title Actions. The section around it carries `data-view-section`. A badge that
 * is a button stands beside the disclosure, whose press still reaches across the header.
 */
export function ViewSectionHeader({
	badge,
	children,
	description,
	disclosure,
	label,
	title,
	toolsStay = false,
	tooltip,
	views,
}: ViewSectionHeaderProps): ReactNode {
	const collapsed = disclosure?.collapsed === true;
	const press = badge?.press;
	const badgeContent =
		badge === undefined ? null : (
			<Tooltip>
				<TooltipTrigger
					render={
						press === undefined ? (
							<span className={styles['badge']} />
						) : (
							<button
								aria-label={press.label}
								className={styles['badge']}
								type='button'
								onClick={press.run}
							/>
						)
					}
				>
					{badge.label}
				</TooltipTrigger>
				<TooltipContent side='bottom'>{badge.hint}</TooltipContent>
			</Tooltip>
		);
	const content = (
		<>
			{disclosure === null ? null : (
				<ProductIcon name={collapsed ? 'chevron-right' : 'chevron-down'} size='disclosure' />
			)}
			<span className={styles['title']}>{title}</span>
			{description === undefined ? null : (
				<span className={styles['description']}>{description}</span>
			)}
			{press === undefined ? badgeContent : null}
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
	// A section without a tooltip only disables it, so one that comes or goes keeps the focused button.
	const named = (
		<Tooltip disabled={tooltip === undefined}>
			<TooltipTrigger render={name} />
			<TooltipContent align='start' className={styles['tooltip']} side='bottom'>
				{tooltip}
			</TooltipContent>
		</Tooltip>
	);
	const header = (
		<div
			className={styles[press === undefined ? 'root' : 'pressable']}
			data-slot='view-section-header'
		>
			{disclosure === null ? named : <h2 className={styles['heading']}>{named}</h2>}
			{press === undefined ? null : badgeContent}
			{collapsed ? null : (
				<div className={styles['tools']} data-stay={toolsStay ? '' : undefined}>
					{children}
				</div>
			)}
		</div>
	);
	return views === undefined ? (
		header
	) : (
		<ViewSectionTitleMenu views={views}>{header}</ViewSectionTitleMenu>
	);
}
