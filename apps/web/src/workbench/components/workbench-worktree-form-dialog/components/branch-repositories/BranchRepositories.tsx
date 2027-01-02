import { useOrchbeeIntl, workbenchMessages } from '@orchbee/i18n';
import { Button, Checkbox, Input } from '@orchbee/ui/components';
import { useState, type ReactNode, type Ref } from 'react';

import type { BranchFormRepository } from '../../../../model/workbench-branch-form';
import { branchReferenceRefusal } from '../../../../utils/branchReferenceRefusal';
import styles from './BranchRepositories.module.css';

interface BranchRepositoriesProps {
	/** What the person entered, by the folder of the repository's Git database. */
	readonly bases: ReadonlyMap<string, string>;
	/** What a new branch of the repository starts at where the person names nothing. */
	readonly defaultBase: (repository: BranchFormRepository['repository']) => string;
	readonly onBaseChange: (commonDirectory: string, base: string) => void;
	readonly onTick: (commonDirectory: string, ticked: boolean) => void;
	readonly ref?: Ref<HTMLUListElement> | undefined;
	readonly repositories: readonly BranchFormRepository[];
}

/**
 * The repositories a branch can be made in, each with its box and, at its end, what it starts at,
 * which a press turns into a field in the same place.
 */
export function BranchRepositories({
	bases,
	defaultBase,
	onBaseChange,
	onTick,
	ref,
	repositories,
}: BranchRepositoriesProps): ReactNode {
	const intl = useOrchbeeIntl();
	/** The repository whose base is a field, with the text it had before. */
	const [editing, setEditing] = useState<{ readonly before: string; readonly key: string } | null>(
		null,
	);
	const end = ({ hasBranch, included, repository, ticked }: BranchFormRepository): ReactNode => {
		if (included) return intl.formatMessage(workbenchMessages.worktreeFormIncluded);
		if (hasBranch) return intl.formatMessage(workbenchMessages.worktreeFormHasBranch);
		const { commonDirectory: key, name } = repository;
		const entered = bases.get(key) ?? '';
		const blank = defaultBase(repository);
		const from = intl.formatMessage(workbenchMessages.worktreeFormFrom, {
			base: entered === '' ? blank : entered,
		});
		if (!ticked) return from;
		const invalid = branchReferenceRefusal(entered) !== null;
		if (editing?.key !== key && !invalid) {
			return (
				<Button
					className={styles['from']}
					size='xs'
					type='button'
					variant='ghost'
					onClick={() => setEditing({ before: entered, key })}
				>
					{from}
				</Button>
			);
		}
		return (
			<Input
				aria-invalid={invalid || undefined}
				aria-label={`${intl.formatMessage(workbenchMessages.worktreeFormBase)}: ${name}`}
				autoCapitalize='off'
				autoComplete='off'
				autoCorrect='off'
				// The press that asked for the field is where the person goes on.
				autoFocus={editing?.key === key}
				className={styles['base']}
				data-code-like='true'
				placeholder={blank}
				size='xs'
				spellCheck={false}
				value={entered}
				onBlur={() => setEditing(null)}
				onChange={(event) => onBaseChange(key, event.currentTarget.value)}
				onKeyDown={(event) => {
					if (event.key !== 'Escape' || editing === null) return;
					// It gives up this field alone; the form stays open.
					event.preventDefault();
					onBaseChange(key, editing.before);
					setEditing(null);
				}}
			/>
		);
	};
	return (
		<ul className={styles['list']} ref={ref}>
			{repositories.map((each) => {
				const { included, repository, ticked } = each;
				const { commonDirectory, name, root } = repository;
				return (
					<li className={styles['row']} data-ticked={ticked || undefined} key={commonDirectory}>
						<label className={styles['name']} title={root}>
							<Checkbox
								checked={ticked}
								disabled={included}
								onCheckedChange={(next) => onTick(commonDirectory, next)}
							/>
							<span>{name}</span>
						</label>
						<span className={styles['end']}>{end(each)}</span>
					</li>
				);
			})}
		</ul>
	);
}
