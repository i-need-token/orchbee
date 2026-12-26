import * as React from 'react';

import { cn } from '#lib';

import styles from './ProductIcon.module.css';

export type ProductIconName =
	| 'account'
	| 'action'
	| 'add'
	| 'agent'
	| 'appearance'
	| 'archive'
	| 'arrow-down'
	| 'arrow-left'
	| 'arrow-right'
	| 'arrow-swap'
	| 'arrow-up'
	| 'bell'
	| 'book'
	| 'case-sensitive'
	| 'checklist'
	| 'clipboard'
	| 'chevron-down'
	| 'chevron-right'
	| 'check'
	| 'circle-outline'
	| 'clear-all'
	| 'close'
	| 'close-all'
	| 'cloud'
	| 'cloud-upload'
	| 'collapse-all'
	| 'color'
	| 'compare-changes'
	| 'contains-emphasized'
	| 'copy'
	| 'debug-disconnect'
	| 'diff-multiple'
	| 'discard'
	| 'edit'
	| 'edit-code'
	| 'ellipsis'
	| 'error'
	| 'exclude'
	| 'expand-all'
	| 'eye'
	| 'eye-closed'
	| 'file'
	| 'file-code'
	| 'files'
	| 'filter'
	| 'folder'
	| 'folder-opened'
	| 'git-branch'
	| 'git-branch-changes'
	| 'git-branch-conflicts'
	| 'git-branch-staged-changes'
	| 'git-commit'
	| 'git-fetch'
	| 'git-graph'
	| 'git-merge'
	| 'git-stash'
	| 'git-stash-apply'
	| 'git-stash-pop'
	| 'globe'
	| 'go-to-file'
	| 'go-to-search'
	| 'gripper'
	| 'history'
	| 'icon-tile'
	| 'info'
	| 'inspect'
	| 'json'
	| 'keyboard'
	| 'layout'
	| 'link'
	| 'link-external'
	| 'list-filter'
	| 'list-flat'
	| 'list-selection'
	| 'list-tree'
	| 'loading'
	| 'lock-small'
	| 'machine'
	| 'map'
	| 'more-vertical'
	| 'new-file'
	| 'new-folder'
	| 'open-in-window'
	| 'open-preview'
	| 'output'
	| 'panels'
	| 'picture-in-picture'
	| 'pin'
	| 'pin-outline'
	| 'pin-unsaved'
	| 'play'
	| 'plug'
	| 'preserve-case'
	| 'preview'
	| 'question'
	| 'refresh'
	| 'regex'
	| 'remove'
	| 'replace'
	| 'replace-all'
	| 'repo'
	| 'repo-pull'
	| 'repo-push'
	| 'repo-selected'
	| 'restore'
	| 'save'
	| 'save-all'
	| 'save-as'
	| 'search'
	| 'search-fuzzy'
	| 'search-stop'
	| 'screen-full'
	| 'screen-normal'
	| 'select-all'
	| 'settings'
	| 'sidebar-left'
	| 'sidebar-left-off'
	| 'sidebar-right'
	| 'sidebar-right-off'
	| 'source-control'
	| 'split-down'
	| 'stop'
	| 'sync'
	| 'tabs'
	| 'tag'
	| 'target'
	| 'terminal'
	| 'thinking'
	| 'tools'
	| 'trash'
	| 'ungroup'
	| 'unsaved'
	| 'warning'
	| 'whitespace'
	| 'whole-word'
	| 'word-wrap'
	| 'worktree'
	| 'zoom-in'
	| 'zoom-out';

interface ProductIconProps {
	readonly name: ProductIconName;
	readonly size?: 'disclosure' | 'menu-leading' | 'section-action';
}

export function ProductIcon({ name, size }: ProductIconProps): React.ReactNode {
	return (
		<span
			aria-hidden='true'
			className={cn(
				styles['root'],
				name === 'action' && styles['action'],
				name === 'appearance' && styles['appearance'],
				name === 'archive' && styles['archive'],
				name === 'arrow-swap' && styles['arrowSwap'],
				name === 'book' && styles['book'],
				name === 'checklist' && styles['checklist'],
				name === 'clipboard' && styles['clipboard'],
				name === 'circle-outline' && styles['circleOutline'],
				name === 'close-all' && styles['closeAll'],
				name === 'cloud-upload' && styles['cloudUpload'],
				name === 'collapse-all' && styles['collapseAll'],
				name === 'compare-changes' && styles['compareChanges'],
				name === 'contains-emphasized' && styles['containsEmphasized'],
				name === 'diff-multiple' && styles['diffMultiple'],
				name === 'edit-code' && styles['editCode'],
				name === 'exclude' && styles['exclude'],
				name === 'expand-all' && styles['expandAll'],
				name === 'file-code' && styles['fileCode'],
				name === 'git-branch-changes' && styles['gitBranchChanges'],
				name === 'git-branch-conflicts' && styles['gitBranchConflicts'],
				name === 'git-branch-staged-changes' && styles['gitBranchStagedChanges'],
				name === 'git-commit' && styles['gitCommit'],
				name === 'git-fetch' && styles['gitFetch'],
				name === 'git-graph' && styles['gitGraph'],
				name === 'git-merge' && styles['gitMerge'],
				name === 'git-stash' && styles['gitStash'],
				name === 'git-stash-apply' && styles['gitStashApply'],
				name === 'git-stash-pop' && styles['gitStashPop'],
				name === 'go-to-search' && styles['goToSearch'],
				name === 'json' && styles['json'],
				name === 'layout' && styles['layout'],
				name === 'list-filter' && styles['listFilter'],
				name === 'list-flat' && styles['listFlat'],
				name === 'list-selection' && styles['listSelection'],
				name === 'list-tree' && styles['listTree'],
				name === 'map' && styles['map'],
				name === 'new-folder' && styles['newFolder'],
				name === 'open-preview' && styles['openPreview'],
				name === 'output' && styles['output'],
				name === 'preserve-case' && styles['preserveCase'],
				name === 'preview' && styles['preview'],
				name === 'regex' && styles['regex'],
				name === 'replace' && styles['replace'],
				name === 'replace-all' && styles['replaceAll'],
				name === 'repo' && styles['repo'],
				name === 'repo-pull' && styles['repoPull'],
				name === 'repo-push' && styles['repoPush'],
				name === 'repo-selected' && styles['repoSelected'],
				name === 'save-all' && styles['saveAll'],
				name === 'search-fuzzy' && styles['searchFuzzy'],
				name === 'search-stop' && styles['searchStop'],
				name === 'select-all' && styles['selectAll'],
				name === 'tag' && styles['tag'],
				name === 'target' && styles['target'],
				name === 'thinking' && styles['thinking'],
				name === 'whitespace' && styles['whitespace'],
				name === 'whole-word' && styles['wholeWord'],
				name === 'word-wrap' && styles['wordWrap'],
				name === 'worktree' && styles['worktree'],
			)}
			data-icon={name}
			data-icon-size={size}
		/>
	);
}
