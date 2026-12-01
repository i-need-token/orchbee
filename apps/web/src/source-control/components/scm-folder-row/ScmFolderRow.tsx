import type { ReactNode } from 'react';

import type { VirtualTreeRowState } from '../../../virtual-tree';
import type { ScmPathDecorations } from '../../model/ScmPathDecorations';
import { ScmChangeRow } from '../scm-change-row/ScmChangeRow';
import { useScmFolderMark } from './hooks/useScmFolderMark';

interface ScmFolderRowProps {
	/** The row's inline buttons. */
	readonly actions: ReactNode;
	/** The session's Git decorations; null while there are none to draw. */
	readonly decorations: ScmPathDecorations | null;
	/** Whether the row holds the tree's focus. */
	readonly focused: boolean;
	/** The characters of the label that the tree's find matched. */
	readonly highlights: VirtualTreeRowState['highlights'];
	/** The folder's compact path. */
	readonly label: string;
	readonly path: string;
}

/** A folder of the Changes or of a commit's in tree view. */
export function ScmFolderRow({
	actions,
	decorations,
	focused,
	highlights,
	label,
	path,
}: ScmFolderRowProps): ReactNode {
	return (
		<ScmChangeRow
			actions={actions}
			count={null}
			description=''
			focused={focused}
			highlights={{ description: [], name: highlights }}
			icon={null}
			label={label}
			mark={useScmFolderMark(decorations, path)}
			path={path}
			struckThrough={false}
		/>
	);
}
