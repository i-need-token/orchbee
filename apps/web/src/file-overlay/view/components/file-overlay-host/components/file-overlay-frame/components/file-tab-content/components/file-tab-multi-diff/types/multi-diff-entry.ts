import type { ComponentProps } from 'react';

import type { loadCodeEditor } from '../../../../../../../../../../../code-editor';

type CodeEditorRuntime = Awaited<ReturnType<typeof loadCodeEditor>>;

/** A change as the multi-diff lists it. */
export type MultiDiffEntry = ComponentProps<
	CodeEditorRuntime['CodeEditorMultiDiffView']
>['entries'][number];
