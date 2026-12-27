# @orchbee/desktop-client-protocol

Private package entries export only symbols consumed in this repository, enforced by Knip `includeEntryExports`. Internal contracts, generated assets and independent conformance evidence retain their owners; their presence does not automatically expand the public entry. New clients add exports for admitted uses.

Strict, runtime-neutral data contracts for the Electron-specific capability boundary between Orchbee Desktop and the canonical `apps/web` renderer.

## Scope

The package owns the announcement of a document's Server connection: its ports, in the fixed `DESKTOP_SERVER_CONNECTION_PORT_ROLES` order, and the facts only Main can know about that document. The first port carries opaque Client connection bytes; the protocol inside it belongs to the Server's Client contract. Its one other message, from the page, reports how many relayed bytes the page has read, once each chunk's handling returns; Main relays output only while what is unread stays under its bound. The second is that document's Project Folder acquisition port. The third is its background-status port, which carries from the page to Main the tray's list of Agents waiting for attention or in error, terminal and working Agent counts for Quit All, and whether a finished turn still awaits acknowledgement. The page also asks to show the window or open Quit All's confirmation from a terminal that can't reconnect. When a tray item is selected, Main sends the Agent's Presentation and binding back over this port so the page can navigate to the terminal. Main also sends a stop of the window's Session, a Session update's and Quit All's where Main cannot reach this computer's Sessions, under a stop identity Main chose, because only the page's Server connection can ask for it. The page answers what became of the stop, and Main reads its progress with `operation status`. The fourth is its window-update port: Main offers the newer window version the window may switch to, or none, on connection and at each change, with where its update stands from a press until the window has left, and answers a request it cannot carry out with waiting while a terminal keeps it out or failure when launching the newer window fails, and one that first waits for the Session's managed machines with how many still install the version; the page asks only for the version offered, naming the place it shows (its displayed terminal or else its Workspace) by the Workbench identity schemas of `@orchbee/workbench-client-protocol`, or for a version its Session's Server knows and nothing has downloaded, whose download it has that Server run and whose end it then tells, and asks Main to refresh its offer from disk once an update check settles. The first document of a window that Update relaunched receives that place as `relaunchPlace`, and so does the first document after a Session switch that names a terminal to open. The announcement also says whether Main keeps Quit All for that window, as `quitAllAvailable`. The `file-host` port carries what the File Bar asks of this computer's file manager for files of a Worker on this computer: to show a file or folder selected in it, and to ask for a file to save as in the system's Save As dialog, which Main shows one at a time and answers under the page's number with the chosen path or none. An Agent's conversation on this computer asks the same way for files in the system's dialog for opening files, starting in the conversation's folder; Main answers with each picked file's path and name, and for an image a small PNG picture of it, or none. For files of a Worker elsewhere it carries downloads: the page asks for a place in the same kind of dialog, and Main answers only whether the person chose one; the page then sends the steps that make the item there, Main answers each once with its failure or none and writes nowhere but at that place, and a download that is cancelled, or cut off by the end of the port, leaves nothing. It also carries Desktop's quit question: the page says whenever it starts or stops holding unsaved work, and while it holds some, Main holds a quit, or a close of the window that would end the document, and asks the page under a number Main chose; the page answers each question once, saying whether the quit may go ahead. Main asks the same way before a reload it does by itself. A document that ends leaves its unsaved edits over this port, and Main hands them to the window's next document, which says once it took them. The page also asks Main to bring the window forward for files dropped on it.

The `web-pages` port carries the web pages Main shows over the document. The page sends the catalog of the Session's web contents, the pages it shows with their place and stacking and whether something of its own covers them, the keys it keeps while a page has the keyboard, and the person's requests and answers for a page and its popup; Main sends first whether Chromium's sandbox contains the pages, then each page's state with the popup it shows, that a page took the keyboard, a still of a covered page or popup, a kept key the person pressed in a page, a page's request for a new page, and find results.

Local Project Folder acquisition distinguishes existing-Folder selection, native parent selection, and explicit child creation. Creation commands carry the parent selection identity, a monotonic attempt and one bounded name, never a renderer-selected path. Known no-effect failures permit explicit correction on that parent. Successful or uncertain creation consumes it and requires an exact creation-request acknowledgement before another operation; retirement reports retained receipts only during Main lifetime. Folder acquisition returns a validated path without carrying group membership; Workbench resolves addition through the immutable resource namespace. See the [owning contract](../../apps/desktop/docs/project-folder-acquisition.md).

Outside the ports, the page posts to its own window the color its theme gives the Windows caption buttons' symbols, as `#rrggbb`, whenever that theme changes; the preload forwards only a message that parses, on `DESKTOP_WINDOW_CAPTION_IPC_CHANNEL`, and Main parses the color again before drawing the buttons with it. The same way, the page posts the language it shows, now and whenever that changes, which the preload forwards on `DESKTOP_WINDOW_LANGUAGE_IPC_CHANNEL` for the labels of the menus Main opens over the page. The same way, the page posts the site of each fault it contains or lets escape, a closed token from `DesktopWindowFaultSiteSchema` and never a message or stack, which the preload forwards on `DESKTOP_WINDOW_FAULT_IPC_CHANNEL` for Main's diagnostic log. A run of frames that each gave the browser's "ResizeObserver loop" notice goes the same way on `DESKTOP_WINDOW_RESIZE_LOOP_IPC_CHANNEL`, as its length and a part of the window from `DesktopWindowPartSchema`.

Settings data shapes belong to their controls in `apps/web`, and launch profiles to `@orchbee/workbench-client-protocol`; no Electron channel carries them.

It contains no Electron imports, UI, broker, coordinator, transport lifecycle, authentication, terminal projection, PTY, or VT behavior. The contract grants only the scoped capability represented by each port.

## Use

Applications import schemas and inferred types from the package root. Every process, IPC, Window, or MessagePort boundary parses untrusted values before passing them to an internal owner.

```ts
import { DesktopServerConnectionWindowMessageSchema } from '@orchbee/desktop-client-protocol';

const message = DesktopServerConnectionWindowMessageSchema.safeParse(untrustedMessage);
```

## Verification

Run from the repository root:

```sh
pnpm --filter @orchbee/desktop-client-protocol build
pnpm --filter @orchbee/desktop-client-protocol typecheck
pnpm --filter @orchbee/desktop-client-protocol test
pnpm --filter @orchbee/desktop-client-protocol test:exports
```
