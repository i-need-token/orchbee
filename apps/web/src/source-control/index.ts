export { SourceControl } from './SourceControl';
export { ScmBlame } from './components/scm-blame/ScmBlame';
export { SCM_INCOMING_MARKS } from './constants/scm-incoming-marks';
export { SCM_STATUS_MESSAGES } from './constants/scm-status-messages';
export { followScmPathDecorations } from './model/followScmPathDecorations';
export { ScmClosedRepositories } from './model/ScmClosedRepositories';
export { scmChangedFiles } from './model/scmChangedFiles';
export type { ScmStatusColor } from './model/scm-resource';
export type { ScmFileDecoration } from './model/scmFileDecorations';
export { scmOverlayChanges } from './model/scmOverlayChanges';
export type { ScmPathDecoration, ScmPathDecorations } from './model/ScmPathDecorations';
export { useScmPathDecorations } from './hooks/useScmPathDecorations';
export { useScmTimeline } from './hooks/useScmTimeline';
export { useSourceControlCount } from './hooks/useSourceControlCount';
export { useSourceControlAutofetch } from './hooks/useSourceControlAutofetch';
export { useSourceControlNotices } from './hooks/useSourceControlNotices';
export { useSourceControlPrompts } from './hooks/useSourceControlPrompts';
export type { SourceControlFocus } from './types/source-control-focus';
export type {
	SourceControlGitSessions,
	SourceControlNotifications,
	SourceControlQuestions,
	SourceControlQuickInput,
	SourceControlTextFiles,
	SourceControlUnsavedFiles,
	SourceControlWorktrees,
} from './types/source-control-ports';
