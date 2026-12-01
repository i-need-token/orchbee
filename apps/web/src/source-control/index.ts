export { SourceControl } from './SourceControl';
export { ScmBlame } from './components/scm-blame/ScmBlame';
export { SCM_INCOMING_MARKS } from './constants/scm-incoming-marks';
export { SCM_STATUS_MESSAGES } from './constants/scm-status-messages';
export { scmChangedFiles } from './model/scmChangedFiles';
export type { ScmStatusColor } from './model/scm-resource';
export { scmFileDecorations, type ScmFileDecoration } from './model/scmFileDecorations';
export type { ScmIncomingStatus } from './model/ScmIncomingChanges';
export { scmIncomingChangesOf } from './model/scmIncomingChangesOf';
export type { ScmRepositoryState } from './model/ScmWorkspace';
export { scmOverlayChanges } from './model/scmOverlayChanges';
export { scmWorkspaceOf } from './model/scmWorkspaceOf';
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
