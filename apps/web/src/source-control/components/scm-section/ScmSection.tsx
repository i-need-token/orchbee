import { sourceControlMessages, useOrchbeeIntl } from '@orchbee/i18n';
import { ContextMenu, ContextMenuTrigger } from '@orchbee/ui/components';
import type { ReactNode } from 'react';

import {
	ViewSectionHeader,
	type ViewSectionBadge,
	type ViewSectionViews,
} from '../../../view-section';
import type { ScmTreeMenu } from '../../hooks/useScmTreeMenu';
import { ScmContextMenuContent } from '../scm-context-menu-content/ScmContextMenuContent';
import styles from './ScmSection.module.css';

interface ScmSectionProps {
	/** What the section says of itself beside its title. */
	readonly badge?: ViewSectionBadge | undefined;
	/** The section's tree. */
	readonly children: ReactNode;
	readonly collapsed: boolean;
	/** The tree's height in CSS pixels; null to take the room the other sections leave. */
	readonly height: number | null;
	/** The menu of the tree's rows. */
	readonly menu: ScmTreeMenu;
	readonly onFocus: () => void;
	readonly onToggle: () => void;
	readonly title: string;
	/** The title's Actions. */
	readonly tools: ReactNode;
	/** Whether the title's Actions show without the pointer or focus in the section. */
	readonly toolsStay?: boolean | undefined;
	/** Source Control's sections, which the header's menu shows and hides. */
	readonly views: ViewSectionViews;
}

/**
 * A section of Source Control: VS Code's pane header, whose menu shows and hides the sections, over
 * a tree with the menu of its rows.
 */
export function ScmSection({
	badge,
	children,
	collapsed,
	height,
	menu,
	onFocus,
	onToggle,
	title,
	tools,
	toolsStay,
	views,
}: ScmSectionProps): ReactNode {
	const intl = useOrchbeeIntl();
	return (
		<section
			className={styles['root']}
			data-collapsed={collapsed ? '' : undefined}
			data-fill={height === null ? '' : undefined}
			data-view-section=''
			onFocus={onFocus}
		>
			<ViewSectionHeader
				badge={badge}
				disclosure={{ collapsed, onToggle }}
				label={intl.formatMessage(sourceControlMessages.section, { name: title })}
				title={title}
				toolsStay={toolsStay}
				views={views}
			>
				{tools}
			</ViewSectionHeader>
			{collapsed ? null : (
				<ContextMenu>
					<ContextMenuTrigger
						className={styles['body']}
						style={{ '--ob-comp-source-control-section-height': `${height ?? 0}px` }}
						onContextMenu={menu.onTriggerContextMenu}
					>
						{children}
					</ContextMenuTrigger>
					{menu.groups.length === 0 ? null : <ScmContextMenuContent menu={menu} />}
				</ContextMenu>
			)}
		</section>
	);
}
