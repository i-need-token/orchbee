import type { ProductIconName } from '@orchbee/ui/components';

import type { GraphReference } from '../model/graphReferences';

/** What tells a branch, a remote's branch and a tag apart. */
export const REFERENCE_ICONS: Readonly<Record<GraphReference['kind'], ProductIconName>> = {
	branch: 'git-branch',
	'remote-branch': 'cloud',
	tag: 'tag',
};
