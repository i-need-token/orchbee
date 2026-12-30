//! Routes each relayed record to the service that serves it, and each link event to the services
//! whose state it ends. Routing runs on the link's reader: a record is decoded, its operation's
//! grant class and Workspace are checked, and its call starts under the Workspace's current scope.
//! An operation that touches the filesystem moves to a thread of its own, so the reader never
//! waits on a disk. An operation no service serves closes as unsupported, which a Client reads as
//! a machine without it.
//!
//! A service joins in three places, all in this module: its state as a field of [`Services`], its
//! operations as arms of `route`, which hand it the call and the [`View`] it started under, and
//! the link events whose state it holds: a cancel, a lane's close, a connection's loss, a scope
//! change and the drain. A service's own modules take the shared parts they use, such as
//! [`Scopes`], [`Helpers`] or one [`Subscriptions`], and never this module, which depends on them.
//! A subscribing operation keeps its own [`Subscriptions`], whose members every link event that
//! ends calls also ends.

use std::{
    sync::{Arc, mpsc},
    thread,
};

use orchbee_files_protocol::{
    CallClose, CallId, ConnectionId, EncodingName, ErrorCode, FilePath, FilesError, FilesRecord,
    FilesReply, FilesRequest, FsList, FsRead, GitStageContent, GrantClass, HistoryEntryId, LaneId,
    LinkRequest, ReadMode, ReadSource, RecordPlace, RequestError, ScopeUpdate, WorkspaceId,
    decode_files_record, parse_request,
};
use orchbee_local_runtime::DataRoot;

use crate::{
    blocking::Helpers,
    calls::{Call, Calls, DuplicateCall},
    edit, follows,
    fs::{Engine, MachineTrash, Target, Unopened},
    git::{
        self,
        ports::{ShowRead, Trash},
    },
    grants, local_history, roots,
    scope::{Scopes, View, path::NativePath},
    search,
    subscriptions::{Leaving, Subscriptions},
};

/// Every service of the process and the state they share.
pub(crate) struct Services {
    calls: Arc<Calls>,
    scopes: Arc<Scopes>,
    helpers: Helpers,
    /// The file engine's listings, read transfers and watches.
    files: Engine,
    /// The `fs.subscribe` streams.
    roots: Arc<Subscriptions>,
    /// Source control: discovery, status, Git operations and the prompt relay.
    git: git::Service,
    /// File edits: writes and the other `files-edit` operations.
    edit: edit::Service,
    /// Text search and Quick Open's file lists.
    search: search::Service,
    /// Local History, which records what the edits save and move.
    history: Arc<local_history::Service>,
    /// The `fs.follow` streams, which follow the record of an Agent conversation a Client shows.
    follows: Arc<follows::Follows>,
}

impl Services {
    /// The services of one link; `root` keeps what they persist.
    pub(crate) fn new(calls: Arc<Calls>, root: Option<DataRoot>) -> Arc<Self> {
        let helpers = Helpers::new();
        let scopes = Arc::new(Scopes::new());
        let roots = Arc::new(Subscriptions::new());
        let files = Engine::new(helpers.clone(), Arc::clone(&scopes), Arc::clone(&roots));
        let watches = files.repository_watches();
        let trash: Arc<dyn Trash> = Arc::new(MachineTrash);
        let history = Arc::new(local_history::Service::new(
            helpers.clone(),
            root.as_ref().map(DataRoot::local_history),
        ));
        let git = git::Service::start(root, Arc::clone(&scopes), watches, Arc::clone(&trash));
        let observer: Arc<dyn edit::Observer> = Arc::clone(&history) as _;
        let edit = edit::Service::new(helpers.clone(), trash, observer);
        Arc::new(Self {
            calls,
            files,
            scopes,
            helpers,
            roots,
            git,
            edit,
            search: search::Service::new(),
            history,
            follows: Arc::default(),
        })
    }

    /// Serves one relayed record.
    ///
    /// # Errors
    ///
    /// [`DuplicateCall`] when the Server named a call that is still open.
    pub(crate) fn request(self: &Arc<Self>, request: LinkRequest) -> Result<(), DuplicateCall> {
        if let Some(call) = self
            .calls
            .open(request.call, request.connection, request.lane)?
        {
            self.start(call, request.workspace, request.grant, &request.record);
        }
        Ok(())
    }

    /// The Client cancelled call `id`.
    pub(crate) fn cancel(&self, id: CallId) {
        self.calls.cancel(id);
        self.roots.leave(Leaving::Call(id));
        self.files.interest_changed(None);
    }

    /// The Client closed `lane`, with every call on it.
    pub(crate) fn lane_closed(&self, connection: ConnectionId, lane: LaneId) {
        self.calls.cancel_lane(connection, lane);
        self.roots.leave(Leaving::Lane(connection, lane));
        self.files.lane_closed(connection, lane);
        self.files.interest_changed(None);
        self.search.lane_closed(connection, lane);
    }

    /// The Client connection ended, with everything it held.
    pub(crate) fn connection_lost(&self, connection: ConnectionId) {
        self.calls.cancel_connection(connection);
        self.roots.leave(Leaving::Connection(connection));
        self.scopes.connection_lost(connection);
        self.files.connection_lost(connection);
        self.git.connection_lost(connection);
        self.edit.connection_lost(connection);
        self.search.connection_lost(connection);
    }

    /// An Agent in `workspace` settled.
    pub(crate) fn agent_settled(&self, workspace: WorkspaceId) {
        self.git.agent_settled(workspace);
    }

    /// The Server stated a Workspace's scope, which applies to every call that starts after it.
    pub(crate) fn scope(self: &Arc<Self>, update: ScopeUpdate) {
        let workspace = update.workspace;
        let statement = update.clone();
        let changed = self.scopes.update(update);
        // The engine learns of the statement after the scopes, so the members it states for the
        // Workspace find it stated.
        self.git.scope(&statement);
        if changed {
            self.files.interest_changed(Some(workspace));
            self.search.scope_changed(workspace);
        }
        if changed && self.roots.any_in(workspace) {
            let services = Arc::clone(self);
            let refresh = move || {
                roots::refresh(
                    &services.scopes,
                    &services.helpers,
                    &services.roots,
                    workspace,
                );
            };
            // Without a thread the helper cannot start either, so the refresh reports the root as
            // stated at once.
            if let Err(refresh) = on_thread(refresh, |refresh| refresh()) {
                refresh();
            }
        }
    }

    /// Refuses every new call and cancels every open one, ending every subscription.
    pub(crate) fn drain(&self) {
        self.calls.drain();
        self.roots.leave(Leaving::All);
        self.files.drain();
        self.search.drain();
    }

    fn start(
        self: &Arc<Self>,
        call: Call,
        workspace: Option<WorkspaceId>,
        grant: GrantClass,
        record: &[u8],
    ) {
        let json = match decode_files_record(record, RecordPlace::RequestOpen) {
            Ok(FilesRecord::Request(json)) => json,
            // A Put names no Workspace: it brings data to an upload its connection opened.
            Ok(FilesRecord::Put(put)) => return self.files.put(call, put),
            Ok(_) | Err(_) => return call.close(CallClose::InvalidRequest),
        };
        let request = match parse_request(&json) {
            Ok(request) => request,
            Err(RequestError::Unsupported) => return call.close(CallClose::Unsupported),
            Err(RequestError::Invalid) => return call.close(CallClose::InvalidRequest),
        };
        // The Server read the envelope's Workspace from this record, so they agree.
        if workspace != Some(request.workspace()) {
            return call.close(CallClose::InvalidRequest);
        }
        let operation = request.operation();
        if operation.grant() == GrantClass::Lifecycle && grant != GrantClass::Lifecycle {
            return call.reply(&FilesReply::Error(FilesError::new(ErrorCode::Denied)));
        }
        match self
            .scopes
            .view(request.workspace(), call.connection(), operation)
        {
            Ok(view) => self.route(call, view, grant, request),
            Err(refused) => call.reply(&FilesReply::Error(refused)),
        }
    }

    fn route(self: &Arc<Self>, call: Call, view: View, grant: GrantClass, request: FilesRequest) {
        match request {
            FilesRequest::FsSubscribe(request) => {
                let workspace = request.workspace_id;
                self.detach(call, move |services, call| {
                    roots::subscribe(
                        &services.scopes,
                        &services.helpers,
                        &services.roots,
                        workspace,
                        call,
                        || services.files.watch_state(workspace),
                    );
                    services.files.subscribed(workspace);
                });
            }
            FilesRequest::FsGrant(request) => match view.grantable(&request.path, request.source) {
                Ok(path) => {
                    self.detach(call, move |services, call| {
                        let (scopes, helpers) = (&services.scopes, &services.helpers);
                        // A granted file brings its repository to source control.
                        if grants::grant(scopes, helpers, &view, call, path, request.source) {
                            services.git.opened(request.workspace_id, &request.path);
                        }
                        services.files.interest_changed(Some(request.workspace_id));
                    });
                }
                Err(refused) => call.reply(&FilesReply::Error(refused)),
            },
            FilesRequest::FsUngrant(request) => {
                grants::ungrant(&self.scopes, &view, call, &request);
                self.files.interest_changed(Some(request.workspace_id));
            }
            FilesRequest::FsRelease(request) => self.files.release(call, &request),
            FilesRequest::FsRewatch(request) => self.files.rewatch(call, request.workspace_id),
            FilesRequest::FsList(request) => match listed(&view, &request) {
                Ok((path, ignore_root)) => self.files.list(call, path, ignore_root, &request),
                Err(refused) => call.reply(&FilesReply::Error(refused)),
            },
            FilesRequest::FsStat(request) => {
                let paths = request.paths.as_slice().iter();
                let paths = paths
                    .map(|path| {
                        let admitted = match request.source {
                            None => self.readable(&call, &view, path),
                            Some(source) => view.statable(path, source),
                        };
                        (path.clone(), admitted)
                    })
                    .collect();
                self.files.stat(call, paths);
            }
            FilesRequest::FsFollow(request) => {
                let follows = Arc::clone(&self.follows);
                let workspace = request.workspace_id;
                if let Err(call) = on_thread(call, move |call| {
                    follows.follow(call, workspace, &request.path);
                }) {
                    call.close(CallClose::Capacity);
                }
            }
            FilesRequest::FsRead(request) => match &request.source {
                ReadSource::Path(path) => match self.readable(&call, &view, path) {
                    Ok(path) => self.files.read(call, path, &request, None),
                    Err(refused) => {
                        match self
                            .follows
                            .admitted(call.connection(), request.workspace_id, path)
                        {
                            Some((path, admission)) => {
                                self.files.read(call, path, &request, Some(admission));
                            }
                            None => call.reply(&FilesReply::Error(refused)),
                        }
                    }
                },
                ReadSource::Export { export, index } => {
                    let workspace = request.workspace_id;
                    match self.edit.exported(&call, workspace, *export, index.get()) {
                        Ok(path) => self.files.read(call, path, &request, None),
                        Err(refused) => call.reply(&FilesReply::Error(refused)),
                    }
                }
                ReadSource::History { path, entry } => match view.read(path) {
                    Ok(path) => self.read_history(call, path, *entry, &request),
                    Err(refused) => call.reply(&FilesReply::Error(refused)),
                },
            },
            FilesRequest::FsReadChunk(request) => self.files.read_chunk(call, &request),
            FilesRequest::FsGuessEncoding(request) => match view.read(&request.path) {
                Ok(path) => self.files.guess_encoding(call, path),
                Err(refused) => call.reply(&FilesReply::Error(refused)),
            },
            FilesRequest::TransferClose(request) => self.files.close_transfer(call, &request),
            FilesRequest::ScmSubscribe(request) => self.git.subscribe(call, request.workspace_id),
            FilesRequest::GitStatusPage(request) => self.git.status_page(call, &request),
            FilesRequest::GitCheckIgnore(request) => self.git.check_ignore(call, &request),
            FilesRequest::GitCheckRebased(request) => self.git.check_rebased(call, &request),
            FilesRequest::GitRefs(request) => self.git.refs(call, &request),
            FilesRequest::GitUserConfig(request) => self.git.user_config(call, &request),
            FilesRequest::GitCommitTemplate(request) => self.git.commit_template(call, &request),
            FilesRequest::GitOutput(request) => self.git.output(call, &request),
            FilesRequest::GitStage(request) => self.git.stage(call, view, &request),
            FilesRequest::GitUnstage(request) => self.git.unstage(call, view, &request),
            FilesRequest::GitDiscard(request) => self.git.discard(call, view, &request),
            FilesRequest::GitClean(request) => self.git.clean(call, view, &request),
            FilesRequest::GitCommit(request) => self.git.commit(call, view, &request),
            FilesRequest::GitFetch(request) => self.git.fetch(call, view, &request),
            FilesRequest::GitPull(request) => self.git.pull(call, view, &request),
            FilesRequest::GitSync(request) => self.git.sync(call, view, &request),
            FilesRequest::GitPush(request) => self.git.push(call, view, &request),
            FilesRequest::GitInit(request) => self.git.init(call, view, &request),
            FilesRequest::GitMarkSafe(request) => self.git.mark_safe(call, view, &request),
            FilesRequest::GitRefresh(request) => self.git.refresh(call, &request),
            FilesRequest::RepositoryConsent(request) => self.git.consent(call, &request),
            FilesRequest::RepositoryClose(request) => self.git.close(call, &request),
            FilesRequest::RelaySubscribe(request) => {
                let lifecycle = grant == GrantClass::Lifecycle;
                self.git
                    .subscribe_relay(call, request.workspace_id, lifecycle);
            }
            FilesRequest::RelayAnswer(request) => self.git.answer(call, &request),
            FilesRequest::ClientFocus(request) => self.git.focus(call, &request),
            FilesRequest::RequestOutcome(request) => {
                let call = self.edit.outcome(call, &request);
                if let Some(call) = call.and_then(|call| self.history.outcome(call, &request)) {
                    self.git.outcome(call, &request);
                }
            }
            FilesRequest::GitShow(request) => {
                let opened = view.opens(&request.path);
                self.git.show(call, &request, opened, |call| {
                    let (mode, limit) = (request.mode, request.limit.get());
                    let encoding = request.encoding.as_ref();
                    self.files
                        .show_read(call, request.transfer, mode, encoding, limit)
                });
            }
            FilesRequest::FsWrite(request) => {
                // An open upload holds the services weakly, so it never keeps them alive.
                let services = Arc::downgrade(self);
                let (transfer, size) = (request.transfer, request.size.get());
                self.files
                    .upload(call, transfer, size, move |call, content| {
                        if let Some(services) = services.upgrade() {
                            services.detach(call, move |services, call| {
                                services.edit.write(call, view, &request, content);
                            });
                        }
                    });
            }
            FilesRequest::FsCreate(request) => self.detach(call, move |services, call| {
                services.edit.create(call, view, &request);
            }),
            FilesRequest::FsRename(request) => self.detach(call, move |services, call| {
                services.edit.rename(call, view, &request);
            }),
            FilesRequest::FsMove(request) => self.detach(call, move |services, call| {
                services
                    .edit
                    .transfer(call, view, &request, edit::Transfer::Move);
            }),
            FilesRequest::FsCopy(request) => self.detach(call, move |services, call| {
                services
                    .edit
                    .transfer(call, view, &request, edit::Transfer::Copy);
            }),
            FilesRequest::FsExists(request) => self.detach(call, move |services, call| {
                services.edit.exists(call, &view, &request);
            }),
            FilesRequest::FsDelete(request) => self.detach(call, move |services, call| {
                services.edit.delete(call, view, &request);
            }),
            FilesRequest::FsRestore(request) => self.detach(call, move |services, call| {
                services.edit.restore(call, view, &request);
            }),
            FilesRequest::FsClipboard(request) => self.detach(call, move |services, call| {
                services.edit.clipboard(call, view, &request);
            }),
            FilesRequest::PickerOpen(request) => match self.edit.open_picker(&call, &request) {
                Ok(()) => self.detach(call, move |services, call| {
                    services.edit.picker_places(call, &request);
                }),
                Err(refused) => call.reply(&FilesReply::Error(refused)),
            },
            FilesRequest::PickerList(request) => match self.edit.picker_folder(&call, &request) {
                Ok(folder) => self.files.picker_list(call, folder, request.cursor),
                Err(refused) => call.reply(&FilesReply::Error(refused)),
            },
            FilesRequest::PickerClose(request) => self.edit.close_picker(call, &request),
            // An import's session, declarations and files open on this thread in arrival order,
            // so its next requests and Puts may follow before it answers.
            FilesRequest::FsImportBegin(request) => {
                match self.edit.open_import(&call, &view, &request) {
                    Ok(declared) => self.detach(call, move |services, call| {
                        services.edit.import_begin(call, view, &request, declared);
                    }),
                    Err(refused) => call.reply(&FilesReply::Error(refused)),
                }
            }
            FilesRequest::FsImportItems(request) => {
                match self.edit.declare_import(&call, &request) {
                    Ok(declared) => self.detach(call, move |services, call| {
                        services.edit.import_items(call, view, declared);
                    }),
                    Err(refused) => call.reply(&FilesReply::Error(refused)),
                }
            }
            FilesRequest::FsImportFile(request) => {
                let (connection, lane) = (call.connection(), call.lane());
                let opened = self.edit.open_import_file(&call, &request, |size| {
                    self.files.stream(connection, lane, request.transfer, size)
                });
                match opened {
                    Ok(bringing) => self.detach(call, move |services, call| {
                        services.edit.import_file(call, view, bringing);
                    }),
                    Err(Unopened::Capacity) => call.close(CallClose::Capacity),
                    Err(Unopened::Failed(refused)) => call.reply(&FilesReply::Error(refused)),
                }
            }
            FilesRequest::FsImportEnd(request) => self.edit.end_import(call, &request),
            FilesRequest::FsExportBegin(request) => self.edit.export_begin(call, view, &request),
            FilesRequest::FsExportEntries(request) => self.detach(call, move |services, call| {
                services.edit.export_entries(call, &request);
            }),
            FilesRequest::SearchText(request) => self.search.text(call, &view, &request),
            FilesRequest::SearchNext(request) => {
                self.detach(call, move |services, call| {
                    services.search.next(call, &request)
                });
            }
            FilesRequest::SearchFindFiles(request) => {
                let folders = request.folders.as_slice().iter();
                match folders.map(|folder| view.read(folder)).collect() {
                    Ok(folders) => self.detach(call, move |services, call| {
                        services.search.find_files(call, folders, &request);
                    }),
                    Err(refused) => call.reply(&FilesReply::Error(refused)),
                }
            }
            FilesRequest::SearchFindNames(request) => {
                let folders = request.folders.as_slice().iter();
                match folders.map(|folder| view.read(folder)).collect() {
                    Ok(folders) => self.detach(call, move |services, call| {
                        services.search.find_names(call, folders, &request);
                    }),
                    Err(refused) => call.reply(&FilesReply::Error(refused)),
                }
            }
            FilesRequest::SearchCloseCache(request) => self.search.close_cache(call, &request),
            FilesRequest::GitStageContent(request) => {
                // An open upload holds the services weakly, so it never keeps them alive.
                let services = Arc::downgrade(self);
                let (transfer, size) = (request.transfer, request.size.get());
                self.files
                    .upload(call, transfer, size, move |call, content| {
                        if let Some(services) = services.upgrade() {
                            services.detach(call, move |services, call| {
                                match staged(content, &request) {
                                    Ok(content) => {
                                        services.git.stage_content(call, view, &request, content);
                                    }
                                    Err(refused) => call.reply(&FilesReply::Error(refused)),
                                }
                            });
                        }
                    });
            }
            FilesRequest::GitLog(request) => self.git.log(call, &request),
            FilesRequest::GitBlame(request) => self.git.blame(call, &request),
            FilesRequest::GitChanges(request) => self.git.changes(call, &request),
            FilesRequest::GitMergeBase(request) => self.git.merge_base(call, &request),
            FilesRequest::GitStashes(request) => self.git.stashes(call, &request),
            FilesRequest::GitRemoteTags(request) => self.git.remote_tags(call, view, &request),
            FilesRequest::GitCheckout(request) => self.git.checkout(call, view, &request),
            FilesRequest::GitBranchCreate(request) => self.git.branch_create(call, view, &request),
            FilesRequest::GitBranchDelete(request) => self.git.branch_delete(call, view, &request),
            FilesRequest::GitBranchRename(request) => self.git.branch_rename(call, view, &request),
            FilesRequest::GitBranchUpstream(request) => {
                self.git.branch_upstream(call, view, &request);
            }
            FilesRequest::GitBranchDeleteRemote(request) => {
                self.git.branch_delete_remote(call, view, &request);
            }
            FilesRequest::GitMerge(request) => self.git.merge(call, view, &request),
            FilesRequest::GitRebase(request) => self.git.rebase(call, view, &request),
            FilesRequest::GitCherryPick(request) => self.git.cherry_pick(call, view, &request),
            FilesRequest::GitAbort(request) => self.git.abort(call, view, &request),
            FilesRequest::GitUndoCommit(request) => self.git.undo_commit(call, view, &request),
            FilesRequest::GitStashPush(request) => self.git.stash_push(call, view, &request),
            FilesRequest::GitStashApply(request) => self.git.stash_apply(call, view, &request),
            FilesRequest::GitStashPop(request) => self.git.stash_pop(call, view, &request),
            FilesRequest::GitStashDrop(request) => self.git.stash_drop(call, view, &request),
            FilesRequest::GitStashClear(request) => self.git.stash_clear(call, view, &request),
            FilesRequest::GitTagCreate(request) => self.git.tag_create(call, view, &request),
            FilesRequest::GitTagDelete(request) => self.git.tag_delete(call, view, &request),
            FilesRequest::GitTagDeleteRemote(request) => {
                self.git.tag_delete_remote(call, view, &request);
            }
            FilesRequest::GitRemoteAdd(request) => self.git.remote_add(call, view, &request),
            FilesRequest::GitRemoteRemove(request) => self.git.remote_remove(call, view, &request),
            FilesRequest::GitGraph(request) => self.git.graph(call, &request, |call| {
                let (transfer, limit) = (request.transfer, request.limit.get());
                self.files
                    .show_read(call, transfer, ReadMode::Bytes, None, limit)
            }),
            FilesRequest::GitCommits(request) => self.git.commits(call, &request),
            FilesRequest::GitCommitDetails(request) => self.git.commit_details(call, &request),
            FilesRequest::GitTagDetails(request) => self.git.tag_details(call, &request),
            FilesRequest::GitCompare(request) => self.git.compare(call, &request),
            FilesRequest::GitFindCommits(request) => self.git.find_commits(call, &request),
            FilesRequest::GitPreviewMerge(request) => self.git.preview_merge(call, &request),
            FilesRequest::GitReflog(request) => self.git.reflog(call, &request),
            FilesRequest::GitWorktrees(request) => self.git.worktrees(call, &request),
            FilesRequest::GitReset(request) => self.git.reset(call, view, &request),
            FilesRequest::GitRevert(request) => self.git.revert(call, view, &request),
            FilesRequest::GitPick(request) => self.git.pick(call, view, &request),
            FilesRequest::GitMergeWith(request) => self.git.merge_with(call, view, &request),
            FilesRequest::GitRebaseOnto(request) => self.git.rebase_onto(call, view, &request),
            FilesRequest::GitRewrite(request) => self.git.rewrite(call, view, &request),
            FilesRequest::GitSequence(request) => self.git.sequence(call, view, &request),
            FilesRequest::GitBranchMove(request) => self.git.branch_move(call, view, &request),
            FilesRequest::GitBranchRenameFrom(request) => {
                self.git.branch_rename_from(call, view, &request);
            }
            FilesRequest::GitBranchFetch(request) => self.git.branch_fetch(call, view, &request),
            FilesRequest::GitPushRefs(request) => self.git.push_refs(call, view, &request),
            FilesRequest::GitBranchTrack(request) => self.git.branch_track(call, view, &request),
            FilesRequest::GitStashBranch(request) => self.git.stash_branch(call, view, &request),
            FilesRequest::GitStashStore(request) => self.git.stash_store(call, view, &request),
            FilesRequest::GitLineCounts(request) => self.git.line_counts(call, &request),
            FilesRequest::HistoryList(request) => self.detach(call, move |services, call| {
                services.history.list(call, &view, &request);
            }),
            FilesRequest::HistoryFiles(request) => self.detach(call, move |services, call| {
                services.history.files(call, &view, &request);
            }),
            FilesRequest::HistoryLocate(request) => self.detach(call, move |services, call| {
                services.history.locate(call, &view, &request);
            }),
            FilesRequest::HistoryRestore(request) => self.detach(call, move |services, call| {
                services
                    .history
                    .restore(call, view, &request, &services.edit);
            }),
            FilesRequest::HistoryRename(request) => self.detach(call, move |services, call| {
                services.history.rename(call, &view, &request);
            }),
            FilesRequest::HistoryDelete(request) => self.detach(call, move |services, call| {
                services.history.delete(call, &view, &request);
            }),
        }
    }

    /// `fs.read` of Local History entry `entry` of the file at `path`, which scope admitted: the
    /// read transfer opens at once, as a file's does, and a thread of its own supplies the
    /// content the store keeps, which reading may wait on.
    fn read_history(&self, call: Call, path: NativePath, entry: HistoryEntryId, request: &FsRead) {
        let Some(read) = self.files.history_read(call, request) else {
            return;
        };
        let history = Arc::clone(&self.history);
        let supplied = on_thread(read, move |read| match history.content(&path, entry) {
            Ok(content) => Box::new(read).supply(Arc::new(content)),
            Err(error) => Box::new(read).fail(error),
        });
        if let Err(read) = supplied {
            Box::new(read).fail(FilesError::new(ErrorCode::Failed));
        }
    }

    /// `path` for a read under `view`, or as one of the call's connection's clipboard sources,
    /// which a paste reads after the root moves.
    fn readable(
        &self,
        call: &Call,
        view: &View,
        path: &FilePath,
    ) -> Result<NativePath, FilesError> {
        view.read(path)
            .or_else(|refused| self.edit.clipboard_source(call, path).ok_or(refused))
    }

    /// Runs `work` with `call` on a thread of its own, or closes the call as over capacity when no
    /// thread can start.
    fn detach(self: &Arc<Self>, call: Call, work: impl FnOnce(&Self, Call) + Send + 'static) {
        let services = Arc::clone(self);
        if let Err(call) = on_thread(call, move |call| work(&services, call)) {
            call.close(CallClose::Capacity);
        }
    }
}

/// Admits what `fs.list` names: the directory, and the one its ignore files start at, which is the
/// directory or above it.
fn listed(view: &View, request: &FsList) -> Result<(NativePath, Option<NativePath>), FilesError> {
    let path = view.read(&request.path)?;
    let ignore_root = request.ignore_root.as_ref();
    let ignore_root = ignore_root.map(|root| view.read(root)).transpose()?;
    match &ignore_root {
        Some(root) if !path.is_within(root) => Err(FilesError::new(ErrorCode::InvalidRequest)),
        _ => Ok((path, ignore_root)),
    }
}

/// `content`, the UTF-8 text a `git.stage-content` brought, in the encoding the index takes it in.
fn staged(content: Vec<u8>, request: &GitStageContent) -> Result<Vec<u8>, FilesError> {
    let text =
        String::from_utf8(content).map_err(|_| FilesError::new(ErrorCode::InvalidRequest))?;
    let encoding = request
        .encoding
        .as_ref()
        .map_or("utf8", EncodingName::as_str);
    Ok(Target::new(encoding, request.bom).encode(&text))
}

/// Runs `work` with `value` on a new thread, or hands `value` back when no thread can start.
fn on_thread<T: Send + 'static>(value: T, work: impl FnOnce(T) + Send + 'static) -> Result<(), T> {
    let (handover, received) = mpsc::sync_channel(1);
    let started = thread::Builder::new()
        .name("orchbee-files-call".into())
        .spawn(move || {
            if let Ok(value) = received.recv() {
                work(value);
            }
        });
    match started {
        Ok(_) => handover.send(value).map_err(|unsent| unsent.0),
        Err(_) => Err(value),
    }
}

#[cfg(test)]
mod tests;
