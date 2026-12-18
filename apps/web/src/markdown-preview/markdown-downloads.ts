import { createContext } from 'react';

import type { DesktopFileDownloads } from '../file-session';

/**
 * Where a view of Markdown saves what it makes, as a diagram's picture: Desktop's downloads, through
 * the system's save dialog. Null in a browser, which downloads it as the browser does.
 */
export const MarkdownDownloadsContext = createContext<DesktopFileDownloads | null>(null);
