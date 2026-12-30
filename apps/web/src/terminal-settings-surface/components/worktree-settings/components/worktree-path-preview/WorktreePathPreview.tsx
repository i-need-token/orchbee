import { terminalSettingsMessages, useOrchbeeIntl, type MessageDescriptor } from '@orchbee/i18n';
import {
	worktreePathExample,
	worktreePathPatternRefusal,
	type SettingsPlatform,
	type WorktreePathPatternRefusal,
} from '@orchbee/workbench-client-protocol';
import type * as React from 'react';

import { WORKTREE_PATH_VARIABLES } from '../../constants/worktree-path-variables';
import styles from './WorktreePathPreview.module.css';

/** The repository the example places, spelled as the Session's computer spells paths. */
const EXAMPLE_REPOSITORIES = {
	linux: '/home/me/code/my-app',
	macos: '/Users/me/code/my-app',
	windows: 'C:\\code\\my-app',
} as const satisfies Readonly<Record<SettingsPlatform, string>>;
const EXAMPLE_BRANCH = 'feature/login';

const REFUSAL_MESSAGES = {
	'invalid-path': terminalSettingsMessages.pageWorktreePathInvalid,
	'missing-branch': terminalSettingsMessages.pageWorktreePathMissingBranch,
	'unknown-variable': terminalSettingsMessages.pageWorktreePathUnknownVariable,
} as const satisfies Readonly<Record<WorktreePathPatternRefusal, MessageDescriptor>>;

interface WorktreePathPreviewProps {
	readonly id?: string | undefined;
	readonly pattern: string;
	readonly platform: SettingsPlatform;
	/** The main checkout the example places, where one is known; otherwise an example one. */
	readonly repository?: string | undefined;
}

/** Where `pattern` puts a branch of a repository, or why it is no location. */
export function WorktreePathPreview({
	id,
	pattern,
	platform,
	repository = EXAMPLE_REPOSITORIES[platform],
}: WorktreePathPreviewProps): React.ReactNode {
	const intl = useOrchbeeIntl();
	const refusal = worktreePathPatternRefusal(pattern);
	const example =
		refusal === null ? worktreePathExample(pattern, repository, EXAMPLE_BRANCH) : null;
	let preview: string;
	if (refusal !== null)
		preview = intl.formatMessage(REFUSAL_MESSAGES[refusal], WORKTREE_PATH_VARIABLES);
	else if (example === null)
		preview = intl.formatMessage(terminalSettingsMessages.pageWorktreePathUnresolvable);
	else preview = example;
	return (
		<div className={styles['root']} id={id}>
			<span>
				{intl.formatMessage(terminalSettingsMessages.pageWorktreePathExample, {
					branch: EXAMPLE_BRANCH,
					repository,
				})}
			</span>
			<output data-refused={example === null || undefined}>{preview}</output>
		</div>
	);
}
