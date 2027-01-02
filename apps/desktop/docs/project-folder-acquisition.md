# Project Folder Acquisition

## Authority and scope

This reference owns Desktop selection of one existing local Folder for the Workbench's Open Folder….
Workbench owns the user intent and what becomes of the folder, `apps/web` owns the Electron renderer
adapter, `@orchbee/desktop-client-protocol` owns the records on the dedicated renderer capability
port, and Desktop Main owns the native dialog and the form check of a chosen path.

Git discovery or mutation, persistent availability monitoring, remote Folder access, and generic
renderer filesystem access are excluded.

## Existing-Folder selection contract

| Field           | Contract                                                                                                                                                                    |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Problem         | A person choosing `Open Folder…` in the Electron Workbench must choose an existing local Folder through the operating-system dialog instead of entering an unverified path. |
| Intent          | Acquire the one Folder that a Workspace opens in.                                                                                                                           |
| Untrusted input | Renderer commands, request IDs, native dialog results, returned paths, asynchronous completion order, and messages received after either endpoint retires.                  |
| Success         | Main returns one validated, absolute, host-normalized path; Workbench [goes to the Workspace that stands there or makes one](../../web/docs/project-workspace.md#a-folder). |
| Cancellation    | Native cancellation returns `cancelled`, closes the pending interaction, restores focus through the native dialog lifecycle, and invokes no Workbench Action.               |
| Failure         | Busy, dialog, validation, or control failure invokes no Workbench Action and projects one localized dismissible failure.                                                    |
| No-op           | A repeated UI request while one request is pending, a stale or unknown completion, and completion after disposal commit no change.                                          |
| Side effects    | Main opens one window-modal native dialog and checks only the form of the chosen path. It never creates, changes, or removes filesystem content.                            |

## Selection data and ownership

| Mutable fact                                   | Sole owner                                                                       |
| ---------------------------------------------- | -------------------------------------------------------------------------------- |
| Current acquisition phase                      | Mounted Workbench Folder-acquisition workflow                                    |
| Renderer request identity and completion       | Electron Folder-acquisition client                                               |
| One active native operation                    | Desktop Folder-acquisition broker                                                |
| Native dialog and selected-path form check     | Desktop Folder-acquisition runtime                                               |
| Project organization and Workspace Directories | The Server, through Workbench Actions                                            |
| Renderer-document capability lifetime          | `DesktopServerClientApplication`, together with the document's Server connection |

The Workbench workflow has `idle`, `selecting`, `failed`, and terminal `disposed` phases, and
remembers beside them the Project that asked. The Electron renderer client separately owns the
correlated request identity. The protocol result is exactly one of `selected(Path)`, `cancelled`, or
`failed(FailureCode)`.

## Selection path policy

| Decision              | Rule                                                                                                                                                                                                                                                                                       |
| --------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| Selection cardinality | Request one existing Folder; multiple selection is rejected, and Main does not check what the chosen path is.                                                                                                                                                                              |
| Start folder          | The dialog opens beside the folder of the Workspace the window shows, as VS Code's opens beside its folder; in the home folder when that Workspace records none on this computer.                                                                                                          |
| Canonical path        | Require an absolute native path and apply the host `resolve` normalization before validation and publication.                                                                                                                                                                              |
| Symbolic links        | Preserve the normalized path spelling selected by the person; Main does not check the link target.                                                                                                                                                                                         |
| Validation            | Main checks only that the chosen path is a well-formed absolute native path and applies the host `resolve` normalization; whether the folder can hold a Workspace is the Server's decision ([project-workspace.md](../../web/docs/project-workspace.md)), so Main never stats or opens it. |
| Removable locations   | A mounted location may be selected; later removal is handled by existing terminal-launch and future Directory-reconciliation behavior, not by this acquisition.                                                                                                                            |
| Privacy               | The selected path may enter the canonical Workbench document but never enters capability diagnostics or failure text.                                                                                                                                                                      |
| Compensation          | Selection and validation are read-only, so a later rejected Workbench commit has no external effect to compensate.                                                                                                                                                                         |

## Selection transitions

| Event                         | Guard                                   | Result                                                                                              |
| ----------------------------- | --------------------------------------- | --------------------------------------------------------------------------------------------------- |
| Request selection             | Workflow and broker are idle            | Record one target and request identity; open one native dialog.                                     |
| Repeat request                | A selection is pending                  | No-op at Workbench; a direct second protocol request receives `busy`.                               |
| Native selection validates    | Matching request and live capability    | Publish the normalized path; invoke the target Action only if its current semantic guard holds.     |
| Native selection is cancelled | Matching request and live capability    | Return to idle without an Action.                                                                   |
| Native selection fails        | Matching request and live capability    | Enter failed presentation without an Action.                                                        |
| Failure dismissed             | Workflow is failed                      | Return to idle.                                                                                     |
| Renderer document retires     | Any non-disposed phase                  | Dispose both port endpoints and the workflow; ignore any later native completion.                   |
| Unknown or stale completion   | Identity does not match current request | Retire the invalid client transport or ignore the already-retired endpoint; never invoke an Action. |

The operating-system dialog has no timeout: user choice owns its duration. Progress is claimed only
after the native operation resolves while both endpoints remain live. Port disposal cannot close an
already-open operating-system dialog, but it revokes delivery and Workbench mutation authority.

## Selection invariants

- Only a Desktop window's renderer receives the native Folder-acquisition port.
- One renderer document and one broker own at most one pending Folder request.
- A Workbench Action is invoked only for the matching live request's validated `selected` result.
- Cancellation, failure, disposal, and stale completion invoke no Workbench Action.
- Main checks the form of a selected path before publishing it; Workbench never receives a generic filesystem
  primitive.
- No request is replayed after an ambiguous client or broker transport failure.
