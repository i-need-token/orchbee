import { ptPTWebsiteShellMessages } from './website-shell';
import { ptPTWebsiteHomeMessages } from './website-home';
import { ptPTWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
import { ptPTAgentConversationMessages } from './agent-conversation';
import { ptPTAgentConversationComposerMessages } from './agent-conversation-composer';
import { ptPTAgentConversationNavigationMessages } from './agent-conversation-navigation';
import { ptPTAgentConversationPageMessages } from './agent-conversation-page';
import { ptPTAgentConversationRequestsMessages } from './agent-conversation-requests';
import { ptPTNavigationIconMessages } from './navigation-icon';
import { ptPTReleaseNotesMessages } from './release-notes';
import { ptPTUsagePageMessages } from './usage-page';
import { ptPTAgentObservationMessages } from './agent-observation';
import { ptPTAgentStartMessages } from './agent-start';
import { ptPTApplicationRoutingMessages } from './application-routing';
import { ptPTCodeEditorMessages } from './code-editor';

import { ptPTDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { ptPTDesktopMenuMessages } from './desktop-menu';
import { ptPTDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { ptPTDesktopTrayMessages } from './desktop-tray';

import { ptPTDesktopWindowMessages } from './desktop-window';
import { ptPTFileBarMessages } from './file-bar';
import { ptPTFileExplorerMessages } from './file-explorer';
import { ptPTFileOverlayMessages } from './file-overlay';
import { ptPTFileSearchMessages } from './file-search';
import { ptPTFileTimelineMessages } from './file-timeline';
import { ptPTGitGraphMessages } from './git-graph';
import { ptPTGitGraphOperationsMessages } from './git-graph-operations';
import { ptPTKeyboardShortcutMessages } from './keyboard-shortcuts';
import { ptPTMarkdownPreviewMessages } from './markdown-preview';
import { ptPTProcessesPageMessages } from './processes-page';
import { ptPTProjectedTerminalMessages } from './projected-terminal';
import { ptPTSessionConnectionMessages } from './session-connection';
import { ptPTSessionSwitcherMessages } from './session-switcher';
import { ptPTSourceControlMessages } from './source-control';

import { ptPTTerminalSettingsMessages } from './terminal-settings';
import { ptPTWebPagesMessages } from './web-pages';
import { ptPTWorkbenchMessages } from './workbench';

export const ptPTMessages = {
	...ptPTUsagePageMessages,
	...ptPTReleaseNotesMessages,
	...ptPTNavigationIconMessages,
	...ptPTAgentConversationRequestsMessages,
	...ptPTAgentConversationPageMessages,
	...ptPTAgentConversationNavigationMessages,
	...ptPTAgentConversationComposerMessages,
	...ptPTAgentConversationMessages,
	...ptPTWebsiteShellMessages,
	...ptPTWebsiteHomeMessages,
	...ptPTWebsiteDemoMessages,
	...ptPTAgentObservationMessages,
	...ptPTAgentStartMessages,
	...ptPTApplicationRoutingMessages,
	...ptPTCodeEditorMessages,

	...ptPTDesktopDiagnosticsMessages,
	...ptPTDesktopMenuMessages,
	...ptPTDesktopSecureKeyboardEntryMessages,
	...ptPTDesktopTrayMessages,

	...ptPTDesktopWindowMessages,
	...ptPTFileBarMessages,
	...ptPTFileExplorerMessages,
	...ptPTFileOverlayMessages,
	...ptPTFileSearchMessages,
	...ptPTFileTimelineMessages,
	...ptPTGitGraphMessages,
	...ptPTGitGraphOperationsMessages,
	...ptPTKeyboardShortcutMessages,
	...ptPTMarkdownPreviewMessages,
	...ptPTProcessesPageMessages,
	...ptPTProjectedTerminalMessages,
	...ptPTSessionConnectionMessages,
	...ptPTSessionSwitcherMessages,
	...ptPTSourceControlMessages,

	...ptPTTerminalSettingsMessages,
	...ptPTWebPagesMessages,
	...ptPTWorkbenchMessages,
} as const satisfies Readonly<Partial<Record<OrchbeeMessageId, string>>>;
