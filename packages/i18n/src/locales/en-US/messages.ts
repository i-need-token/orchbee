import { enUSWebsiteShellMessages } from './website-shell';
import { enUSWebsiteHomeMessages } from './website-home';
import { enUSWebsiteDemoMessages } from './website-demo';
import { enUSApplicationRoutingMessages } from './application-routing';
import { enUSAgentConversationMessages } from './agent-conversation';
import { enUSAgentConversationComposerMessages } from './agent-conversation-composer';
import { enUSAgentConversationNavigationMessages } from './agent-conversation-navigation';
import { enUSAgentConversationPreviewMessages } from './agent-conversation-preview';
import { enUSAgentConversationPageMessages } from './agent-conversation-page';
import { enUSAgentConversationRequestsMessages } from './agent-conversation-requests';
import { enUSAgentObservationMessages } from './agent-observation';
import { enUSAgentStartMessages } from './agent-start';
import { enUSCodeEditorMessages } from './code-editor';

import { enUSDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { enUSDesktopMenuMessages } from './desktop-menu';
import { enUSDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { enUSDesktopTrayMessages } from './desktop-tray';

import { enUSDesktopWindowMessages } from './desktop-window';
import { enUSFileBarMessages } from './file-bar';
import { enUSFileExplorerMessages } from './file-explorer';
import { enUSFileOverlayMessages } from './file-overlay';
import { enUSFileSearchMessages } from './file-search';
import { enUSFileTimelineMessages } from './file-timeline';
import { enUSGitGraphMessages } from './git-graph';
import { enUSGitGraphOperationsMessages } from './git-graph-operations';
import { enUSKeyboardShortcutMessages } from './keyboard-shortcuts';
import { enUSMarkdownPreviewMessages } from './markdown-preview';
import { enUSNavigationIconMessages } from './navigation-icon';
import { enUSProcessesPageMessages } from './processes-page';
import { enUSProjectedTerminalMessages } from './projected-terminal';
import { enUSReleaseNotesMessages } from './release-notes';
import { enUSSessionConnectionMessages } from './session-connection';
import { enUSSessionSwitcherMessages } from './session-switcher';
import { enUSSourceControlMessages } from './source-control';

import { enUSTerminalSettingsMessages } from './terminal-settings';
import { enUSUsagePageMessages } from './usage-page';
import { enUSWebPagesMessages } from './web-pages';
import { enUSWorkbenchMessages } from './workbench';

export const enUSMessages = {
	...enUSWebsiteShellMessages,
	...enUSWebsiteHomeMessages,
	...enUSWebsiteDemoMessages,
	...enUSApplicationRoutingMessages,
	...enUSAgentConversationMessages,
	...enUSAgentConversationComposerMessages,
	...enUSAgentConversationNavigationMessages,
	...enUSAgentConversationPreviewMessages,
	...enUSAgentConversationPageMessages,
	...enUSAgentConversationRequestsMessages,
	...enUSAgentObservationMessages,
	...enUSAgentStartMessages,
	...enUSCodeEditorMessages,

	...enUSDesktopDiagnosticsMessages,
	...enUSDesktopMenuMessages,
	...enUSDesktopSecureKeyboardEntryMessages,
	...enUSDesktopTrayMessages,

	...enUSDesktopWindowMessages,
	...enUSFileBarMessages,
	...enUSFileExplorerMessages,
	...enUSFileOverlayMessages,
	...enUSFileSearchMessages,
	...enUSFileTimelineMessages,
	...enUSGitGraphMessages,
	...enUSGitGraphOperationsMessages,
	...enUSKeyboardShortcutMessages,
	...enUSMarkdownPreviewMessages,
	...enUSNavigationIconMessages,
	...enUSProcessesPageMessages,
	...enUSProjectedTerminalMessages,
	...enUSReleaseNotesMessages,
	...enUSSessionConnectionMessages,
	...enUSSessionSwitcherMessages,
	...enUSSourceControlMessages,

	...enUSTerminalSettingsMessages,
	...enUSUsagePageMessages,
	...enUSWebPagesMessages,
	...enUSWorkbenchMessages,
} as const;

export type OrchbeeMessageId = keyof typeof enUSMessages;
