import { useLayoutEffect, useState, type ReactNode } from 'react';

import type { PanelFileContent } from '../../../../../../model/panel-workspace-state';
import type { WorkbenchPanelWorkspaceView } from '../../../../../../types/panel-workspace-view';
import styles from './WorkbenchPanelFile.module.css';

interface WorkbenchPanelFileProps {
	readonly content: PanelFileContent;
	readonly panelId: string;
	readonly view: WorkbenchPanelWorkspaceView;
}

/**
 * The body of a Panel that shows a file content, which the file views fill once they have loaded;
 * until then it shows the content's title.
 */
export function WorkbenchPanelFile({ content, panelId, view }: WorkbenchPanelFileProps): ReactNode {
	const attach = view.attachFileContent;
	const [element, setElement] = useState<HTMLDivElement | null>(null);
	// The body is the views' while it shows this content, which a rename or Save As changes in place.
	useLayoutEffect(
		() =>
			element === null || attach === undefined ? undefined : attach({ content, element, panelId }),
		[attach, content, element, panelId],
	);
	return (
		<div className={styles['root']} data-slot='workbench-panel-file' ref={setElement}>
			{attach === undefined ? <p className={styles['title']}>{content.label}</p> : null}
		</div>
	);
}
