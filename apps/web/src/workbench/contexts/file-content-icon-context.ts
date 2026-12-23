import type { ProductIconName } from '@orchbee/ui/components';
import { createContext, useContext } from 'react';

import type { PanelFileContent } from '../components/workbench-panel-workspace/model/panel-layout-types';

/** What a file content draws as its icon: that of the one file it shows, or its view's own. */
export type FileContentIcon =
	| { readonly kind: 'file'; readonly name: string; readonly path: string }
	| { readonly kind: 'view'; readonly name: ProductIconName };

/** Tells a file content's icon; null while nothing can read which view it is. */
export type ReadFileContentIcon = (
	content: Pick<PanelFileContent, 'editor' | 'machine'>,
) => FileContentIcon | null;

/** Until the File Bar's editors load, which alone read which view a content is. */
export const readNoFileContentIcon: ReadFileContentIcon = () => null;

/** What tells the icon of a file content, such as a comparison of a file, a search or the Git graph. */
export const FileContentIconContext = createContext<ReadFileContentIcon>(readNoFileContentIcon);

export function useReadFileContentIcon(): ReadFileContentIcon {
	return useContext(FileContentIconContext);
}
