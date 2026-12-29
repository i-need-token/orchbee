import { zhCNWebsiteShellMessages } from './website-shell';
import { zhCNWebsiteHomeMessages } from './website-home';
import { zhCNWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
import { zhCNAgentConversationMessages } from './agent-conversation';
import { zhCNAgentConversationComposerMessages } from './agent-conversation-composer';
import { zhCNAgentConversationNavigationMessages } from './agent-conversation-navigation';
import { zhCNAgentConversationPreviewMessages } from './agent-conversation-preview';
import { zhCNAgentConversationPageMessages } from './agent-conversation-page';
import { zhCNAgentConversationRequestsMessages } from './agent-conversation-requests';
import { zhCNAgentObservationMessages } from './agent-observation';
import { zhCNAgentStartMessages } from './agent-start';
import { zhCNApplicationRoutingMessages } from './application-routing';
import { zhCNCodeEditorMessages } from './code-editor';

import { zhCNDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { zhCNDesktopMenuMessages } from './desktop-menu';
import { zhCNDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { zhCNDesktopTrayMessages } from './desktop-tray';

import { zhCNDesktopWindowMessages } from './desktop-window';
import { zhCNFileBarMessages } from './file-bar';
import { zhCNFileExplorerMessages } from './file-explorer';
import { zhCNFileOverlayMessages } from './file-overlay';
import { zhCNFileSearchMessages } from './file-search';
import { zhCNFileTimelineMessages } from './file-timeline';
import { zhCNGitGraphMessages } from './git-graph';
import { zhCNGitGraphOperationsMessages } from './git-graph-operations';
import { zhCNKeyboardShortcutMessages } from './keyboard-shortcuts';
import { zhCNMarkdownPreviewMessages } from './markdown-preview';
import { zhCNNavigationIconMessages } from './navigation-icon';
import { zhCNProcessesPageMessages } from './processes-page';
import { zhCNProjectedTerminalMessages } from './projected-terminal';
import { zhCNReleaseNotesMessages } from './release-notes';
import { zhCNSessionConnectionMessages } from './session-connection';
import { zhCNSessionSwitcherMessages } from './session-switcher';
import { zhCNSourceControlMessages } from './source-control';

import { zhCNTerminalSettingsMessages } from './terminal-settings';
import { zhCNUsagePageMessages } from './usage-page';
import { zhCNWebPagesMessages } from './web-pages';
import { zhCNWorkbenchMessages } from './workbench';

export const zhCNMessages = {
	...zhCNWebsiteShellMessages,
	...zhCNWebsiteHomeMessages,
	...zhCNWebsiteDemoMessages,
	...zhCNAgentConversationMessages,
	...zhCNAgentConversationComposerMessages,
	...zhCNAgentConversationNavigationMessages,
	...zhCNAgentConversationPreviewMessages,
	...zhCNAgentConversationPageMessages,
	...zhCNAgentConversationRequestsMessages,
	...zhCNAgentObservationMessages,
	...zhCNAgentStartMessages,
	...zhCNApplicationRoutingMessages,
	...zhCNCodeEditorMessages,

	...zhCNDesktopDiagnosticsMessages,
	...zhCNDesktopMenuMessages,
	...zhCNDesktopSecureKeyboardEntryMessages,
	...zhCNDesktopTrayMessages,

	...zhCNDesktopWindowMessages,
	...zhCNFileBarMessages,
	...zhCNFileExplorerMessages,
	...zhCNFileOverlayMessages,
	...zhCNFileSearchMessages,
	...zhCNFileTimelineMessages,
	...zhCNGitGraphMessages,
	...zhCNGitGraphOperationsMessages,
	...zhCNKeyboardShortcutMessages,
	...zhCNMarkdownPreviewMessages,
	...zhCNNavigationIconMessages,
	...zhCNProcessesPageMessages,
	...zhCNProjectedTerminalMessages,
	...zhCNReleaseNotesMessages,
	...zhCNSessionConnectionMessages,
	...zhCNSessionSwitcherMessages,
	...zhCNSourceControlMessages,

	...zhCNTerminalSettingsMessages,
	...zhCNUsagePageMessages,
	...zhCNWebPagesMessages,
	...zhCNWorkbenchMessages,
} as const satisfies Readonly<Record<OrchbeeMessageId, string>>;
