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
				name === 'account' && styles['account'],
				name === 'action' && styles['action'],
				name === 'add' && styles['add'],
				name === 'agent' && styles['agent'],
				name === 'appearance' && styles['appearance'],
				name === 'archive' && styles['archive'],
				name === 'arrow-down' && styles['arrowDown'],
				name === 'arrow-left' && styles['arrowLeft'],
				name === 'arrow-right' && styles['arrowRight'],
				name === 'arrow-swap' && styles['arrowSwap'],
				name === 'arrow-up' && styles['arrowUp'],
				name === 'bell' && styles['bell'],
				name === 'book' && styles['book'],
				name === 'case-sensitive' && styles['caseSensitive'],
				name === 'checklist' && styles['checklist'],
				name === 'clipboard' && styles['clipboard'],
				name === 'chevron-down' && styles['chevronDown'],
				name === 'chevron-right' && styles['chevronRight'],
				name === 'check' && styles['check'],
				name === 'circle-outline' && styles['circleOutline'],
				name === 'clear-all' && styles['clearAll'],
				name === 'close' && styles['close'],
				name === 'close-all' && styles['closeAll'],
				name === 'cloud' && styles['cloud'],
				name === 'cloud-upload' && styles['cloudUpload'],
				name === 'collapse-all' && styles['collapseAll'],
				name === 'color' && styles['color'],
				name === 'compare-changes' && styles['compareChanges'],
				name === 'contains-emphasized' && styles['containsEmphasized'],
				name === 'copy' && styles['copy'],
				name === 'debug-disconnect' && styles['debugDisconnect'],
				name === 'diff-multiple' && styles['diffMultiple'],
				name === 'discard' && styles['discard'],
				name === 'edit' && styles['edit'],
				name === 'edit-code' && styles['editCode'],
				name === 'ellipsis' && styles['ellipsis'],
				name === 'error' && styles['error'],
				name === 'exclude' && styles['exclude'],
				name === 'expand-all' && styles['expandAll'],
				name === 'eye' && styles['eye'],
				name === 'eye-closed' && styles['eyeClosed'],
				name === 'file' && styles['file'],
				name === 'file-code' && styles['fileCode'],
				name === 'files' && styles['files'],
				name === 'filter' && styles['filter'],
				name === 'folder' && styles['folder'],
				name === 'folder-opened' && styles['folderOpened'],
				name === 'git-branch' && styles['gitBranch'],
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
				name === 'globe' && styles['globe'],
				name === 'go-to-file' && styles['goToFile'],
				name === 'go-to-search' && styles['goToSearch'],
				name === 'gripper' && styles['gripper'],
				name === 'history' && styles['history'],
				name === 'info' && styles['info'],
				name === 'inspect' && styles['inspect'],
				name === 'json' && styles['json'],
				name === 'keyboard' && styles['keyboard'],
				name === 'layout' && styles['layout'],
				name === 'link' && styles['link'],
				name === 'link-external' && styles['linkExternal'],
				name === 'list-filter' && styles['listFilter'],
				name === 'list-flat' && styles['listFlat'],
				name === 'list-selection' && styles['listSelection'],
				name === 'list-tree' && styles['listTree'],
				name === 'loading' && styles['loading'],
				name === 'lock-small' && styles['lockSmall'],
				name === 'machine' && styles['machine'],
				name === 'map' && styles['map'],
				name === 'more-vertical' && styles['moreVertical'],
				name === 'new-file' && styles['newFile'],
				name === 'new-folder' && styles['newFolder'],
				name === 'open-in-window' && styles['openInWindow'],
				name === 'open-preview' && styles['openPreview'],
				name === 'output' && styles['output'],
				name === 'panels' && styles['panels'],
				name === 'picture-in-picture' && styles['pictureInPicture'],
				name === 'pin' && styles['pin'],
				name === 'pin-outline' && styles['pinOutline'],
				name === 'pin-unsaved' && styles['pinUnsaved'],
				name === 'play' && styles['play'],
				name === 'plug' && styles['plug'],
				name === 'preserve-case' && styles['preserveCase'],
				name === 'preview' && styles['preview'],
				name === 'question' && styles['question'],
				name === 'refresh' && styles['refresh'],
				name === 'regex' && styles['regex'],
				name === 'remove' && styles['remove'],
				name === 'replace' && styles['replace'],
				name === 'replace-all' && styles['replaceAll'],
				name === 'repo' && styles['repo'],
				name === 'repo-pull' && styles['repoPull'],
				name === 'repo-push' && styles['repoPush'],
				name === 'repo-selected' && styles['repoSelected'],
				name === 'restore' && styles['restore'],
				name === 'save' && styles['save'],
				name === 'save-all' && styles['saveAll'],
				name === 'save-as' && styles['saveAs'],
				name === 'search' && styles['search'],
				name === 'search-fuzzy' && styles['searchFuzzy'],
				name === 'search-stop' && styles['searchStop'],
				name === 'screen-full' && styles['screenFull'],
				name === 'screen-normal' && styles['screenNormal'],
				name === 'select-all' && styles['selectAll'],
				name === 'settings' && styles['settings'],
				name === 'sidebar-left' && styles['sidebarLeft'],
				name === 'sidebar-left-off' && styles['sidebarLeftOff'],
				name === 'sidebar-right' && styles['sidebarRight'],
				name === 'sidebar-right-off' && styles['sidebarRightOff'],
				name === 'source-control' && styles['sourceControl'],
				name === 'split-down' && styles['splitDown'],
				name === 'stop' && styles['stop'],
				name === 'sync' && styles['sync'],
				name === 'tabs' && styles['tabs'],
				name === 'tag' && styles['tag'],
				name === 'target' && styles['target'],
				name === 'terminal' && styles['terminal'],
				name === 'thinking' && styles['thinking'],
				name === 'tools' && styles['tools'],
				name === 'trash' && styles['trash'],
				name === 'ungroup' && styles['ungroup'],
				name === 'unsaved' && styles['unsaved'],
				name === 'warning' && styles['warning'],
				name === 'whitespace' && styles['whitespace'],
				name === 'whole-word' && styles['wholeWord'],
				name === 'word-wrap' && styles['wordWrap'],
				name === 'worktree' && styles['worktree'],
				name === 'zoom-in' && styles['zoomIn'],
				name === 'zoom-out' && styles['zoomOut'],
			)}
			data-icon={name}
			data-icon-size={size}
		/>
	);
}
