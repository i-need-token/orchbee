import { ptBRWebsiteShellMessages } from './website-shell';
import { ptBRWebsiteHomeMessages } from './website-home';
import { ptBRWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
import { ptBRAgentConversationMessages } from './agent-conversation';
import { ptBRAgentConversationComposerMessages } from './agent-conversation-composer';
import { ptBRAgentConversationNavigationMessages } from './agent-conversation-navigation';
import { ptBRAgentConversationPageMessages } from './agent-conversation-page';
import { ptBRAgentConversationRequestsMessages } from './agent-conversation-requests';
import { ptBRNavigationIconMessages } from './navigation-icon';
import { ptBRReleaseNotesMessages } from './release-notes';
import { ptBRUsagePageMessages } from './usage-page';
import { ptBRAgentObservationMessages } from './agent-observation';
import { ptBRAgentStartMessages } from './agent-start';
import { ptBRApplicationRoutingMessages } from './application-routing';
import { ptBRCodeEditorMessages } from './code-editor';

import { ptBRDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { ptBRDesktopMenuMessages } from './desktop-menu';
import { ptBRDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { ptBRDesktopTrayMessages } from './desktop-tray';

import { ptBRDesktopWindowMessages } from './desktop-window';
import { ptBRFileBarMessages } from './file-bar';
import { ptBRFileExplorerMessages } from './file-explorer';
import { ptBRFileOverlayMessages } from './file-overlay';
import { ptBRFileSearchMessages } from './file-search';
import { ptBRFileTimelineMessages } from './file-timeline';
import { ptBRGitGraphMessages } from './git-graph';
import { ptBRGitGraphOperationsMessages } from './git-graph-operations';
import { ptBRKeyboardShortcutMessages } from './keyboard-shortcuts';
import { ptBRMarkdownPreviewMessages } from './markdown-preview';
import { ptBRProcessesPageMessages } from './processes-page';
import { ptBRProjectedTerminalMessages } from './projected-terminal';
import { ptBRSessionConnectionMessages } from './session-connection';
import { ptBRSessionSwitcherMessages } from './session-switcher';
import { ptBRSourceControlMessages } from './source-control';

import { ptBRTerminalSettingsMessages } from './terminal-settings';
import { ptBRWebPagesMessages } from './web-pages';
import { ptBRWorkbenchMessages } from './workbench';

export const ptBRMessages = {
	...ptBRUsagePageMessages,
	...ptBRReleaseNotesMessages,
	...ptBRNavigationIconMessages,
	...ptBRAgentConversationRequestsMessages,
	...ptBRAgentConversationPageMessages,
	...ptBRAgentConversationNavigationMessages,
	...ptBRAgentConversationComposerMessages,
	...ptBRAgentConversationMessages,
	...ptBRWebsiteShellMessages,
	...ptBRWebsiteHomeMessages,
	...ptBRWebsiteDemoMessages,
	...ptBRAgentObservationMessages,
	...ptBRAgentStartMessages,
	...ptBRApplicationRoutingMessages,
	...ptBRCodeEditorMessages,

	...ptBRDesktopDiagnosticsMessages,
	...ptBRDesktopMenuMessages,
	...ptBRDesktopSecureKeyboardEntryMessages,
	...ptBRDesktopTrayMessages,

	...ptBRDesktopWindowMessages,
	...ptBRFileBarMessages,
	...ptBRFileExplorerMessages,
	...ptBRFileOverlayMessages,
	...ptBRFileSearchMessages,
	...ptBRFileTimelineMessages,
	...ptBRGitGraphMessages,
	...ptBRGitGraphOperationsMessages,
	...ptBRKeyboardShortcutMessages,
	...ptBRMarkdownPreviewMessages,
	...ptBRProcessesPageMessages,
	...ptBRProjectedTerminalMessages,
	...ptBRSessionConnectionMessages,
	...ptBRSessionSwitcherMessages,
	...ptBRSourceControlMessages,

	...ptBRTerminalSettingsMessages,
	...ptBRWebPagesMessages,
	...ptBRWorkbenchMessages,
} as const satisfies Readonly<Partial<Record<OrchbeeMessageId, string>>>;
