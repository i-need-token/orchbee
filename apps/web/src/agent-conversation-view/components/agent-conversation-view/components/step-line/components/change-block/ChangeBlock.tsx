import { useMemo, type ReactNode } from 'react';

import {
	CONVERSATION_LIMITS,
	filePlaces,
	type StepRow,
} from '../../../../../../../agent-conversation-policy';
import { useConversationView } from '../../../../contexts/conversation-view-context';
import { ChangedFileLine } from '../../../changed-file-line/ChangedFileLine';
import { FileChangeBody } from '../../../file-change-body/FileChangeBody';
import styles from './ChangeBlock.module.css';

interface ChangeBlockProps {
	readonly row: StepRow;
}

/**
 * The files one step changed, as its popup shows them: each in a line with its change under it; past
 * a few, each file's line first, which opens to its change in place. A step that changed files
 * outside the workspace names the folder they are in once, above them. A step that changed one file
 * shows only the change, since the popup's title names the file.
 */
export function ChangeBlock({ row }: ChangeBlockProps): ReactNode {
	const { togglePart, workspace } = useConversationView();
	const { changes } = row.step;
	const { base, places } = useMemo(() => {
		const paths: string[] = [];
		for (const change of changes) {
			paths.push(change.path);
			if (change.movedTo !== null) paths.push(change.movedTo);
		}
		return filePlaces(paths, workspace);
	}, [changes, workspace]);
	const folds = changes.length > CONVERSATION_LIMITS.stepFilesOpen;
	const [only] = changes;
	if (changes.length === 1 && only !== undefined) {
		return <FileChangeBody change={only} part='d0' row={row} />;
	}
	return (
		<div className={styles['root']}>
			{base === null ? null : <p className={styles['base']}>{base}</p>}
			{changes.map((change, index) => {
				// A step's changes keep their order, and each one's parts are kept by its place.
				const filePart = `f${String(index)}`;
				const open = !folds || row.parts.has(filePart);
				return (
					<div key={index} className={styles['file']}>
						<ChangedFileLine
							added={change.added}
							created={change.change === 'created'}
							deleted={change.change === 'deleted'}
							movedTo={change.movedTo === null ? null : (places.get(change.movedTo) ?? null)}
							opens={
								folds
									? { kind: 'toggle', open, toggle: (next) => togglePart(row, filePart, next) }
									: null
							}
							path={change.path}
							place={places.get(change.path) ?? { directory: '', name: change.path }}
							removed={change.removed}
						/>
						{open ? <FileChangeBody change={change} part={`d${String(index)}`} row={row} /> : null}
					</div>
				);
			})}
		</div>
	);
}
