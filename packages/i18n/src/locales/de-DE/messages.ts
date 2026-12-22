import { deDEWebsiteShellMessages } from './website-shell';
import { deDEWebsiteHomeMessages } from './website-home';
import { deDEWebsiteDemoMessages } from './website-demo';
import type { OrchbeeMessageId } from '../en-US';
import { deDEAgentObservationMessages } from './agent-observation';
import { deDEAgentStartMessages } from './agent-start';
import { deDEApplicationRoutingMessages } from './application-routing';
import { deDECodeEditorMessages } from './code-editor';

import { deDEDesktopDiagnosticsMessages } from './desktop-diagnostics';
import { deDEDesktopMenuMessages } from './desktop-menu';
import { deDEDesktopSecureKeyboardEntryMessages } from './desktop-secure-keyboard-entry';
import { deDEDesktopTrayMessages } from './desktop-tray';

import { deDEDesktopWindowMessages } from './desktop-window';
import { deDEFileBarMessages } from './file-bar';
import { deDEFileExplorerMessages } from './file-explorer';
import { deDEFileOverlayMessages } from './file-overlay';
import { deDEFileSearchMessages } from './file-search';
import { deDEFileTimelineMessages } from './file-timeline';
import { deDEKeyboardShortcutMessages } from './keyboard-shortcuts';
import { deDEMarkdownPreviewMessages } from './markdown-preview';
import { deDEProjectedTerminalMessages } from './projected-terminal';
import { deDESessionConnectionMessages } from './session-connection';
import { deDESessionSwitcherMessages } from './session-switcher';
import { deDESourceControlMessages } from './source-control';

import { deDETerminalSettingsMessages } from './terminal-settings';
import { deDEWorkbenchMessages } from './workbench';

export const deDEMessages = {
	...deDEWebsiteShellMessages,
	...deDEWebsiteHomeMessages,
	...deDEWebsiteDemoMessages,
	...deDEAgentObservationMessages,
	...deDEAgentStartMessages,
	...deDEApplicationRoutingMessages,
	...deDECodeEditorMessages,

	...deDEDesktopDiagnosticsMessages,
	...deDEDesktopMenuMessages,
	...deDEDesktopSecureKeyboardEntryMessages,
	...deDEDesktopTrayMessages,

	...deDEDesktopWindowMessages,
	...deDEFileBarMessages,
	...deDEFileExplorerMessages,
	...deDEFileOverlayMessages,
	...deDEFileSearchMessages,
	...deDEFileTimelineMessages,
	...deDEKeyboardShortcutMessages,
	...deDEMarkdownPreviewMessages,
	...deDEProjectedTerminalMessages,
	...deDESessionConnectionMessages,
	...deDESessionSwitcherMessages,
	...deDESourceControlMessages,

	...deDETerminalSettingsMessages,
	...deDEWorkbenchMessages,
} as const satisfies Readonly<Partial<Record<OrchbeeMessageId, string>>>;
