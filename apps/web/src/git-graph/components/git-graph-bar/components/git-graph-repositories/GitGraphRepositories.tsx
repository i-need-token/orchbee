import { gitGraphMessages, useOrchbeeIntl } from '@orchbee/i18n';
import {
	Button,
	DropdownMenu,
	DropdownMenuContent,
	DropdownMenuItem,
	DropdownMenuShortcut,
	DropdownMenuTrigger,
	MenuSearch,
	ProductIcon,
	Tooltip,
	TooltipContent,
	TooltipTrigger,
	type ProductIconName,
} from '@orchbee/ui/components';
import { useMemo, useRef, useState, type ReactNode } from 'react';

import type { FilePathRules } from '../../../../../file-session';
import type { ScmPlacedRepository, ScmRepositoryKind } from '../../../../../source-control';
import { useMenuChoice } from '../../../../../view-section';
import { matchingRepositoryRows, repositoryRows } from '../../../../utils/repository-rows';
import { folderName } from '../../../../utils/worktree-text';
import styles from './GitGraphRepositories.module.css';

interface GitGraphRepositoriesProps {
	/** Whether the button has room for the repository's name. */
	readonly named: boolean;
	/** Has this tab show another repository. */
	readonly onShow: (repository: string) => void;
	/** The repositories the graph's files show, the one it shows among them. */
	readonly repositories: readonly ScmPlacedRepository[];
	/** The repository the graph shows, by its top folder. */
	readonly repository: string;
	/** The folder the files start at; null while it is not known, and where there is none. */
	readonly root: string | null;
	/** How the machine spells paths; null until it said so. */
	readonly rules: FilePathRules | null;
}

/** From how many repositories on the menu starts with a search field. */
const SEARCH_FROM = 8;

const ICONS: Readonly<Record<ScmRepositoryKind, ProductIconName>> = {
	repository: 'repo',
	submodule: 'archive',
	worktree: 'worktree',
};

function isCutShort(element: HTMLElement | null): boolean {
	return element !== null && element.scrollWidth > element.clientWidth;
}

/**
 * Which repository the graph shows, and the way to another one that the same files show. Its menu
 * lists them as Source Control does, each under the one it belongs to, with the folder it lies in at
 * the row's end and a check on the one shown. Choosing one has this tab show it.
 */
export function GitGraphRepositories({
	named,
	onShow,
	repositories,
	repository,
	root,
	rules,
}: GitGraphRepositoriesProps): ReactNode {
	const intl = useOrchbeeIntl();
	const [query, setQuery] = useState('');
	const [tooltipOpen, setTooltipOpen] = useState(false);
	const trigger = useRef<HTMLButtonElement>(null);
	const name = useRef<HTMLSpanElement>(null);
	const { choose, finalFocus } = useMenuChoice(trigger);
	const rows = useMemo(
		() => repositoryRows(repositories, rules, root),
		[repositories, root, rules],
	);
	const shown = folderName(repository);
	const label = intl.formatMessage(gitGraphMessages.repositorySwitch, { repository: shown });
	const searched = rows.length >= SEARCH_FROM;
	const listed = searched ? matchingRepositoryRows(rows, query) : rows;
	const items = listed.map(({ depth, kind, name: folder, repository: path, where }) => {
		const current = path === repository;
		return (
			<DropdownMenuItem
				aria-current={current || undefined}
				key={path}
				onClick={() => {
					if (!current) choose(() => onShow(path));
				}}
			>
				{Array.from({ length: depth }, (_, level) => (
					<span className={styles['indent']} key={level} />
				))}
				<ProductIcon name={ICONS[kind]} size='menu-leading' />
				<span className={styles['label']}>{folder}</span>
				{where === null ? null : (
					<DropdownMenuShortcut className={styles['where']}>
						<span className={styles['folder']}>
							<bdi dir='ltr'>{where}</bdi>
						</span>
					</DropdownMenuShortcut>
				)}
				<span className={styles['mark']}>
					{current ? <ProductIcon name='check' size='menu-leading' /> : null}
				</span>
			</DropdownMenuItem>
		);
	});
	// The name in sight needs no tooltip; an icon alone does, and so does a name cut short.
	const onTooltip = (open: boolean): void =>
		setTooltipOpen(open && (!named || isCutShort(name.current)));
	return (
		<Tooltip open={tooltipOpen} onOpenChange={onTooltip}>
			<DropdownMenu
				onOpenChange={(open) => {
					// Each opening starts unfiltered.
					if (!open) setQuery('');
				}}
			>
				<DropdownMenuTrigger
					render={
						<TooltipTrigger
							render={
								<Button
									aria-label={label}
									className={styles['trigger']}
									data-named={named ? '' : undefined}
									ref={trigger}
									size={named ? 'xs' : 'icon-xs'}
									variant='ghost'
								/>
							}
						/>
					}
				>
					<ProductIcon name='repo' />
					{named ? (
						<>
							<span className={styles['name']} ref={name}>
								{shown}
							</span>
							<ProductIcon name='chevron-down' size='disclosure' />
						</>
					) : null}
				</DropdownMenuTrigger>
				<DropdownMenuContent align='start' className={styles['menu']} finalFocus={finalFocus}>
					{searched ? (
						<MenuSearch
							emptyLabel={
								listed.length === 0
									? intl.formatMessage(gitGraphMessages.repositoryNone)
									: undefined
							}
							label={intl.formatMessage(gitGraphMessages.repositorySearch)}
							query={query}
							onQueryChange={setQuery}
						>
							{items}
						</MenuSearch>
					) : (
						items
					)}
				</DropdownMenuContent>
			</DropdownMenu>
			<TooltipContent>{named ? shown : label}</TooltipContent>
		</Tooltip>
	);
}
