import { ptBRWebsiteShellMessages } from './website-shell';
import { ptBRWebsiteHomeMessages } from './website-home';
import { ptBRWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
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
import { ptBRKeyboardShortcutMessages } from './keyboard-shortcuts';
import { ptBRMarkdownPreviewMessages } from './markdown-preview';
import { ptBRProjectedTerminalMessages } from './projected-terminal';
import { ptBRSessionConnectionMessages } from './session-connection';
import { ptBRSessionSwitcherMessages } from './session-switcher';
import { ptBRSourceControlMessages } from './source-control';

import { ptBRTerminalSettingsMessages } from './terminal-settings';
import { ptBRWorkbenchMessages } from './workbench';

export const ptBRMessages = {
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
	...ptBRKeyboardShortcutMessages,
	...ptBRMarkdownPreviewMessages,
	...ptBRProjectedTerminalMessages,
	...ptBRSessionConnectionMessages,
	...ptBRSessionSwitcherMessages,
	...ptBRSourceControlMessages,

	...ptBRTerminalSettingsMessages,
	...ptBRWorkbenchMessages,
} as const satisfies Readonly<Partial<Record<OrchbeeMessageId, string>>>;
