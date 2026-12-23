import { ProductIcon } from '@orchbee/ui/components';
import { FileIcon } from '@orchbee/ui/file-icon';
import type { ReactNode } from 'react';

import { useReadFileContentIcon } from '../../contexts/file-content-icon-context';
import type { PanelFileContent } from '../workbench-panel-workspace/model/panel-layout-types';

interface WorkbenchFileContentIconProps {
	readonly content: PanelFileContent;
}

/** The icon of a file content on its Tab or Panel, the same as in the row of the overlay's tabs. */
export function WorkbenchFileContentIcon({ content }: WorkbenchFileContentIconProps): ReactNode {
	const { label, path } = content;
	const icon = useReadFileContentIcon()(content);
	if (icon === null) return <FileIcon name={label} path={path ?? label} />;
	if (icon.kind === 'view') return <ProductIcon name={icon.name} />;
	return <FileIcon name={icon.name} path={icon.path} />;
}
