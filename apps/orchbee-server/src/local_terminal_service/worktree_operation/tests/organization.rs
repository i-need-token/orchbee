use super::*;
use orchbee_capability_node_protocol::{
    HostCreationId, HostEpoch, HostLaunchAccepted, HostLaunchState, HostTerminalId,
    HostTerminalIdentity, TerminalLaunchMode, TerminalLaunchOutcome, TerminalLaunchResult,
};
use orchbee_server::{
    WorkbenchGrant, WorkbenchTabClosePreparation, WorkbenchTabCloseResolution,
    WorkbenchWorkspaceCloseBegin,
};

fn open(source: &WorkbenchWorkspaceId) -> WorktreeIntent {
    WorktreeIntent::Open {
        source: WorktreeSource::Workspace {
            workspace_id: source.clone(),
        },
        selector: WorktreeSelector::Path {
            path: WorkbenchDirectoryPath::parse("C:/new-checkout").unwrap(),
        },
        label: None,
        geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
        trust_repository: false,
    }
}

fn opened() -> Completion {
    Completion::Checkout(
        WorktreeCheckout::new(
            AbsoluteCwd::new("C:/repo").unwrap(),
            AbsoluteCwd::new("C:/repo/.git").unwrap(),
            AbsoluteCwd::new("C:/new-checkout").unwrap(),
            Some(GitReference::new("topic").unwrap()),
            false,
        )
        .unwrap(),
    )
}

/// Starts the one shell the Server launches and returns the program it runs first, if any.
fn complete_one_shell(fixture: &mut Fixture) -> Option<String> {
    let CapabilityNodeMessage::AuthorizedTerminalLaunch(launch) = fixture.next_request().unwrap()
    else {
        panic!("one terminal launch")
    };
    let first_command = launch.agent_start().map(|start| start.program().to_owned());
    let TerminalLaunchMode::Immediate(geometry) = launch.mode() else {
        panic!("shell geometry")
    };
    let outcome = TerminalLaunchOutcome::HostAccepted(HostLaunchAccepted::new(
        HostTerminalIdentity::new(
            HostCreationId::from_bytes([5; 16]).unwrap(),
            HostEpoch::from_bytes([6; 16]).unwrap(),
            HostTerminalId::from_bytes([7; 16]).unwrap(),
        ),
        HostLaunchState::Started(geometry),
    ));
    write_message(
        &mut fixture.peer,
        &CapabilityNodeMessage::TerminalLaunchResult(
            TerminalLaunchResult::new(launch.authorization(), outcome).unwrap(),
        ),
    )
    .unwrap();
    first_command
}

/// A base that serves every repository is the only one a repository may lack.
#[test]
fn default_bases_yield_to_the_narrower_one_and_setup_cannot_undo_creation() {
    use orchbee_capability_node_protocol::TerminalLaunchRejection;
    use orchbee_local_runtime::{UserSettingsLoad, WorktreeRepository};
    use orchbee_workbench_protocol::{WorktreeReference, WorktreeRepositorySettings};

    let reference = |base: &str| WorktreeReference::parse(base).unwrap();
    for (explicit, repository, every, expected) in [
        (None, None, None, ("HEAD", false)),
        (None, None, Some("main"), ("main", true)),
        (None, Some("develop"), Some("main"), ("develop", false)),
        (Some("HEAD"), Some("develop"), Some("main"), ("HEAD", false)),
    ] {
        let mut fixture = Fixture::new();
        let mut load = UserSettingsLoad::default();
        load.settings.worktree_base = every.map(reference);
        load.settings
            .worktree_repositories
            .push(WorktreeRepository {
                settings: WorktreeRepositorySettings {
                    root: r"c:\Repo".into(),
                    directory: WorkbenchDirectoryPath::parse(r"c:\Repo").unwrap(),
                    base: repository.map(reference),
                    path: None,
                    after_create: vec!["echo marker".into()],
                },
                destination: None,
            });
        fixture.service.install_configuration(&load).unwrap();
        let intent = WorktreeIntent::Create {
            source: WorktreeSource::Workspace {
                workspace_id: fixture.workspace.clone(),
            },
            branch: Some(reference("topic")),
            base: explicit.map(reference),
            path: Some(WorkbenchDirectoryPath::parse("C:/new-checkout").unwrap()),
            label: None,
            geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
            trust_repository: false,
            agent_start: None,
            agent_choices: None,
            agent_message: None,
        };
        assert!(matches!(
            fixture.start(intent.clone()),
            Outcome::Available { .. }
        ));
        fixture.finish_job(checkout(false));
        let create = fixture.finish_job(opened());
        assert!(
            matches!(create.action, WorktreeMutationJobAction::Start(intent)
            if matches!(intent.mutation(), WorktreeMutation::Create { base, base_optional, .. }
                if (base.as_str(), *base_optional) == expected))
        );
        complete_one_shell(&mut fixture);
        let CapabilityNodeMessage::AuthorizedTerminalLaunch(setup) =
            fixture.next_request().unwrap()
        else {
            panic!("independent setup shell")
        };
        assert_eq!(setup.cwd().unwrap().as_str(), r"C:\new-checkout");
        assert!(setup.launch().is_some() && setup.agent_start().is_none());
        let created = fixture.settled();
        assert!(matches!(created, Status::Opened { reused: false, .. }));
        let outcome = TerminalLaunchOutcome::Rejected(TerminalLaunchRejection::CapacityExceeded);
        write_message(
            &mut fixture.peer,
            &CapabilityNodeMessage::TerminalLaunchResult(
                TerminalLaunchResult::new(setup.authorization(), outcome).unwrap(),
            ),
        )
        .unwrap();
        assert!(
            matches!(fixture.start(intent), Outcome::Available { status, .. } if *status == created)
        );
    }
}

/// A create without a path goes where its repository's own rule puts it, else where the rule for
/// every repository does; a peer that joins one folder for every repository then reads none.
#[test]
fn a_create_without_a_path_follows_its_repositorys_own_location_rule_first() {
    use orchbee_local_runtime::{UserSettingsLoad, WorktreeRepository};
    use orchbee_workbench_protocol::{
        WorktreeLocation, WorktreePathPattern, WorktreeReference, WorktreeRepositorySettings,
    };

    let pattern = |text: &str| WorktreePathPattern::parse(text).unwrap();
    for (root, expected, folder) in [
        ("c:/REPO", "D:/own/topic", None),
        ("c:/other", "D:/every/repo/topic", None),
        ("", "D:/every/repo/topic", Some("D:/every")),
    ] {
        let mut fixture = Fixture::new();
        let mut load = UserSettingsLoad::default();
        load.settings.worktree_destination = pattern("D:/every/{repo}/{branch}");
        if !root.is_empty() {
            load.settings
                .worktree_repositories
                .push(WorktreeRepository {
                    settings: WorktreeRepositorySettings {
                        root: root.into(),
                        directory: WorkbenchDirectoryPath::parse(root).unwrap(),
                        base: None,
                        path: Some(pattern("D:/own/{branch}")),
                        after_create: vec![],
                    },
                    destination: Some(pattern("D:/own/{branch}")),
                });
        }
        fixture.service.install_configuration(&load).unwrap();
        let request = orchbee_workbench_protocol::ConfigurationRequest {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(&format!("{:032x}", 90)).unwrap(),
            session_id: snapshot(&fixture.service).session_id,
            action: orchbee_workbench_protocol::ConfigurationAction::Current,
        };
        let orchbee_workbench_protocol::ConfigurationOutcome::Current { snapshot: read } =
            fixture.service.execute_configuration(request).outcome
        else {
            panic!("a configuration snapshot")
        };
        assert_eq!(
            fixture
                .service
                .configuration_for_earlier_peer(read)
                .worktrees,
            WorktreeLocation::Directory(folder.map(str::to_owned)),
            "{root:?}"
        );
        assert!(matches!(
            fixture.start(WorktreeIntent::Create {
                source: WorktreeSource::Workspace {
                    workspace_id: fixture.workspace.clone(),
                },
                branch: Some(WorktreeReference::parse("topic").unwrap()),
                base: None,
                path: None,
                label: None,
                geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
                trust_repository: false,
                agent_start: None,
                agent_choices: None,
                agent_message: None,
            }),
            Outcome::Available { .. }
        ));
        fixture.finish_job(checkout(false));
        let create = fixture.finish_job(opened());
        assert!(
            matches!(create.action, WorktreeMutationJobAction::Start(intent)
                if matches!(intent.mutation(), WorktreeMutation::Create { path, .. }
                    if path.as_str() == expected)),
            "{root:?}"
        );
    }
}

/// The new Workspace's first shell runs the catalog Agent only when the Create named one.
#[test]
fn create_hands_its_agent_start_to_the_new_workspaces_first_shell_only_when_named() {
    let codex = orchbee_workbench_protocol::AgentStartSelector::parse("codex").unwrap();
    for (name, agent_start, expected) in [
        ("no Agent named", None, None),
        (
            "an Agent named",
            Some(codex),
            Some(codex.agent().executable()),
        ),
    ] {
        let mut fixture = Fixture::new();
        let source = fixture.workspace.clone();
        assert!(
            matches!(
                fixture.start(WorktreeIntent::Create {
                    source: WorktreeSource::Workspace {
                        workspace_id: source
                    },
                    branch: Some(
                        orchbee_workbench_protocol::WorktreeReference::parse("topic").unwrap()
                    ),
                    base: None,
                    path: Some(WorkbenchDirectoryPath::parse("C:/new-checkout").unwrap()),
                    label: None,
                    geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
                    trust_repository: false,
                    agent_start,
                    agent_choices: None,
                    agent_message: None,
                }),
                Outcome::Available { .. }
            ),
            "{name}"
        );
        fixture.finish_job(checkout(false));
        fixture.finish_job(opened());
        assert_eq!(
            complete_one_shell(&mut fixture).as_deref(),
            expected,
            "{name}"
        );
        assert!(
            matches!(
                fixture.settled(),
                Status::Opened {
                    reused: false,
                    terminal_outcome: Some(
                        orchbee_workbench_protocol::WorkbenchTerminalOutcome::Started { .. }
                    ),
                    ..
                }
            ),
            "{name}"
        );
    }
}

#[test]
fn asynchronous_worktree_completion_uses_the_sources_current_project_and_regroup_sends_no_host_requests()
 {
    let mut fixture = Fixture::new();
    let source = fixture.workspace.clone();
    assert!(matches!(
        fixture.start(open(&source)),
        Outcome::Available {
            project_id: None,
            ..
        }
    ));
    fixture.finish_job(checkout(false));
    // Git preparation is now admitted, but its completion is deliberately held.
    let preparing = fixture.receive();
    fixture.reply(
        &preparing,
        WorktreeMutationOutcome::Start(WorktreeMutationStartOutcome::Accepted),
    );
    let completion = fixture.receive();
    let WorkbenchCommandOutcome::ProjectCreated {
        project_id: current,
        ..
    } = navigation(
        &fixture.service,
        200,
        WorkbenchAction::ProjectCreate {
            label: WorkbenchLabel::parse("current grouping").unwrap(),
            project_id: None,
        },
    )
    else {
        panic!("project")
    };
    assert!(matches!(
        navigation(
            &fixture.service,
            201,
            WorkbenchAction::WorkspaceSetProject {
                workspace_id: source.clone(),
                project_id: Some(current.clone())
            }
        ),
        WorkbenchCommandOutcome::WorkspaceProjectChanged { .. }
    ));
    let before_attach = snapshot(&fixture.service);
    fixture.reply(
        &completion,
        WorktreeMutationOutcome::Poll(WorktreeMutationPollOutcome::Completed(opened())),
    );
    complete_one_shell(&mut fixture);
    let Status::Opened {
        workspace_id: created,
        reused: false,
        terminal_outcome: Some(orchbee_workbench_protocol::WorkbenchTerminalOutcome::Started { .. }),
        ..
    } = fixture.settled()
    else {
        panic!("opened")
    };
    let after = snapshot(&fixture.service);
    assert_eq!(
        after.navigation.workspace(&created).unwrap().project_id,
        Some(current.clone())
    );
    assert_eq!(
        after.navigation.workspace(&source),
        before_attach.navigation.workspace(&source)
    );
    assert_eq!(after.navigation.projects, before_attach.navigation.projects);
    assert_eq!(
        after.terminal_contexts.len(),
        before_attach.terminal_contexts.len() + 1
    );
    let checkout_before = fixture
        .service
        .coordinator
        .lock()
        .unwrap()
        .worktree_authority()
        .unwrap()
        .worktree_checkout(&source)
        .unwrap();

    for (id, action) in [
        (
            202,
            WorkbenchAction::WorkspaceSetProject {
                workspace_id: created.clone(),
                project_id: None,
            },
        ),
        (
            203,
            WorkbenchAction::WorkspaceCreateProject {
                workspace_id: created.clone(),
                label: WorkbenchLabel::parse("new group").unwrap(),
            },
        ),
        (
            204,
            WorkbenchAction::ProjectDissolve {
                project_id: current,
            },
        ),
    ] {
        let before = snapshot(&fixture.service);
        assert!(matches!(
            navigation(&fixture.service, id, action),
            WorkbenchCommandOutcome::WorkspaceProjectChanged { .. }
                | WorkbenchCommandOutcome::ProjectDissolved { .. }
        ));
        let after = snapshot(&fixture.service);
        assert_eq!(
            after.terminal_contexts, before.terminal_contexts,
            "bound runtime identities and layouts are stable"
        );
        assert_eq!(after.navigation.directories, before.navigation.directories);
        assert_eq!(
            after.navigation.workspace_order,
            before.navigation.workspace_order
        );
    }
    assert_eq!(
        fixture
            .service
            .coordinator
            .lock()
            .unwrap()
            .worktree_authority()
            .unwrap()
            .worktree_checkout(&source),
        Some(checkout_before)
    );
    assert!(
        matches!(
            fixture.read(),
            Outcome::Available {
                project_id: None,
                ..
            }
        ),
        "receipt retains original requested metadata"
    );
    fixture
        .peer
        .set_read_timeout(Some(Duration::from_millis(50)))
        .unwrap();
    assert!(
        fixture.next_request().is_err(),
        "regroup/dissolve must send neither PTY launch nor Git mutation requests"
    );
}

/// A Workspace outside any Project whose own Directory is the opened checkout.
fn ungrouped_holder(fixture: &Fixture, label: &str) -> WorkbenchWorkspaceId {
    ungrouped_holder_at(fixture, label, "C:/new-checkout")
}

fn ungrouped_holder_at(fixture: &Fixture, label: &str, directory: &str) -> WorkbenchWorkspaceId {
    let WorkbenchCommandOutcome::WorkspaceCreated { workspace_id, .. } = navigation(
        &fixture.service,
        50,
        WorkbenchAction::WorkspaceCreate {
            project_id: None,
            label: WorkbenchLabel::parse(label).unwrap(),
        },
    ) else {
        panic!("workspace")
    };
    let snapshot = snapshot(&fixture.service);
    let command = WorkbenchCommand {
        protocol_version: ProtocolVersion,
        request_id: id(51),
        session_id: snapshot.session_id,
        expected_revision: snapshot.revision,
        action: WorkbenchAction::WorkspacePrimaryDirectoryAccept {
            workspace_id: workspace_id.clone(),
            path: WorkbenchDirectoryPath::parse(directory).unwrap(),
        },
    };
    let result = fixture
        .service
        .coordinator
        .lock()
        .unwrap()
        .accept_workspace_directory(command, WorkerId::parse(&"09".repeat(16)).unwrap());
    assert!(matches!(
        result.outcome,
        WorkbenchCommandOutcome::WorkspacePrimaryDirectoryAccepted { .. }
    ));
    workspace_id
}

fn open_from_directory() -> WorktreeIntent {
    WorktreeIntent::Open {
        source: WorktreeSource::Directory {
            path: WorkbenchDirectoryPath::parse("C:/repo").unwrap(),
        },
        selector: WorktreeSelector::Path {
            path: WorkbenchDirectoryPath::parse("C:/new-checkout").unwrap(),
        },
        label: None,
        geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
        trust_repository: false,
    }
}

/// The Project menu's Open Worktree: the reused Workspace lands where a new one would.
#[test]
fn directory_source_with_a_project_moves_a_reused_ungrouped_workspace_into_it() {
    let mut fixture = Fixture::new();
    let holder = ungrouped_holder(&fixture, "holder");
    assert!(matches!(
        fixture.start(open_from_directory()),
        Outcome::Available { .. }
    ));
    fixture.finish_job(checkout(false));
    fixture.finish_job(opened());
    let Status::Opened {
        workspace_id,
        reused: true,
        ..
    } = fixture.settled()
    else {
        panic!("reused")
    };
    assert_eq!(workspace_id, holder);
    assert_eq!(
        snapshot(&fixture.service)
            .navigation
            .workspace(&holder)
            .unwrap()
            .project_id,
        Some(fixture.project.clone())
    );
}

/// On a case-sensitive volume `/trees/Foo` and `/trees/foo` are two directories, so a Workspace
/// standing in one is neither reused for the other nor holds it against removal.
#[test]
fn a_posix_checkout_differing_only_in_case_is_another_directory() {
    let fixture = Fixture::new();
    let holder = ungrouped_holder(&fixture, "holder");
    let worker = WorkerId::parse(&"09".repeat(16)).unwrap();
    let path = |value| WorkbenchDirectoryPath::parse(value).unwrap();
    let mut coordinator = fixture.service.coordinator.lock().unwrap();
    let authority = coordinator.worktree_authority().unwrap();
    authority.follow_workspace_directory(&holder, &path("/trees/foo"));
    assert_eq!(
        authority.checkout_workspaces(&path("/trees/foo"), &worker),
        std::slice::from_ref(&holder)
    );
    assert_eq!(
        authority.checkout_workspaces(&path("/trees/Foo"), &worker),
        []
    );
    assert_eq!(authority.checkout_holders(&path("/trees/Foo"), &worker), []);
}

/// Removes its temporary folder, however the test ends.
#[cfg(windows)]
struct TemporaryFolder(std::path::PathBuf);

#[cfg(windows)]
impl Drop for TemporaryFolder {
    fn drop(&mut self) {
        let _ = std::fs::remove_dir_all(&self.0);
    }
}

/// On Windows a Workspace whose directory is typed in 8.3 short form stands in that folder under its
/// long spelling too, and the shell's long-form report of it records nothing and commits no
/// revision. The test returns early where the volume writes no 8.3 alias for the folder.
#[cfg(windows)]
#[test]
fn a_short_form_primary_and_its_shells_long_form_are_one_folder() {
    const NAME: &str = "orchbee451longfoldername";
    let root =
        TemporaryFolder(std::env::temp_dir().join(format!("orchbee-451-{}", std::process::id())));
    std::fs::create_dir_all(root.0.join(NAME)).unwrap();
    // The System32 shell, by absolute path, so a PATH shim named cmd.exe cannot answer instead.
    let shell = std::path::PathBuf::from(
        std::env::var_os("SystemRoot").unwrap_or_else(|| "C:\\Windows".into()),
    )
    .join("System32")
    .join("cmd.exe");
    let output = std::process::Command::new(shell)
        .current_dir(&root.0)
        .args([
            "/D",
            "/C",
            "for %I in (orchbee451longfoldername) do @echo %~snI",
        ])
        .output()
        .unwrap();
    let short_name = String::from_utf8_lossy(&output.stdout).trim().to_owned();
    assert!(
        !short_name.is_empty(),
        "the shell printed no short name: {}",
        String::from_utf8_lossy(&output.stderr)
    );
    if short_name.eq_ignore_ascii_case(NAME) {
        return;
    }
    let long_root = std::fs::canonicalize(&root.0)
        .unwrap()
        .to_string_lossy()
        .trim_start_matches(r"\\?\")
        .to_owned();
    let (short, long) = (
        format!(r"{long_root}\{short_name}"),
        format!(r"{long_root}\{NAME}"),
    );
    assert!(
        std::fs::metadata(&short).is_ok(),
        "the short name {short} does not resolve"
    );
    let fixture = Fixture::new();
    let holder = ungrouped_holder_at(&fixture, "holder", &short);
    let worker = WorkerId::parse(&"09".repeat(16)).unwrap();
    let long = WorkbenchDirectoryPath::parse(&long).unwrap();
    let before = snapshot(&fixture.service).revision;
    {
        let mut coordinator = fixture.service.coordinator.lock().unwrap();
        let authority = coordinator.worktree_authority().unwrap();
        authority.follow_workspace_directory(&holder, &long);
        assert_eq!(
            authority.checkout_workspaces(&long, &worker),
            std::slice::from_ref(&holder)
        );
    }
    let after = snapshot(&fixture.service);
    assert_eq!(after.revision, before);
    assert_eq!(
        after
            .navigation
            .workspace(&holder)
            .unwrap()
            .terminal_directory,
        None
    );
}

/// A Workspace created in the checkout has moved away: Open starts a new one there, while Remove
/// still counts the checkout as that Workspace's own Directory.
#[test]
fn a_workspace_that_left_a_checkout_is_not_reused_but_still_holds_it_against_removal() {
    let mut fixture = Fixture::new();
    let gone = ungrouped_holder(&fixture, "gone");
    let (path, worker) = (
        WorkbenchDirectoryPath::parse("C:/new-checkout").unwrap(),
        WorkerId::parse(&"09".repeat(16)).unwrap(),
    );
    {
        let mut coordinator = fixture.service.coordinator.lock().unwrap();
        let authority = coordinator.worktree_authority().unwrap();
        authority
            .follow_workspace_directory(&gone, &WorkbenchDirectoryPath::parse("C:/plain").unwrap());
        assert_eq!(authority.checkout_workspaces(&path, &worker), []);
        assert_eq!(
            authority.checkout_holders(&path, &worker),
            std::slice::from_ref(&gone)
        );
    }
    assert!(matches!(
        fixture.start(open_from_directory()),
        Outcome::Available { .. }
    ));
    fixture.finish_job(checkout(false));
    fixture.finish_job(opened());
    complete_one_shell(&mut fixture);
    let Status::Opened {
        workspace_id,
        reused: false,
        ..
    } = fixture.settled()
    else {
        panic!("a new Workspace")
    };
    assert_ne!(workspace_id, gone);
    assert_eq!(
        snapshot(&fixture.service)
            .navigation
            .workspace(&gone)
            .unwrap()
            .project_id,
        None
    );
}

#[test]
fn directory_source_without_a_project_opens_an_ungrouped_workspace() {
    let mut fixture = Fixture::new();
    let before = snapshot(&fixture.service);
    assert!(matches!(
        fixture.apply(Action::Start {
            operation_id: id(40),
            project_id: None,
            intent: WorktreeIntent::Open {
                source: WorktreeSource::Directory {
                    path: WorkbenchDirectoryPath::parse("C:/repo").unwrap(),
                },
                selector: WorktreeSelector::Path {
                    path: WorkbenchDirectoryPath::parse("C:/new-checkout").unwrap(),
                },
                label: None,
                geometry: WorkbenchTerminalGeometry::new(80, 24, 8, 16).unwrap(),
                trust_repository: false,
            },
        }),
        Outcome::Available {
            project_id: None,
            ..
        }
    ));
    fixture.finish_job(checkout(false));
    fixture.finish_job(opened());
    complete_one_shell(&mut fixture);
    let Status::Opened {
        workspace_id: created,
        reused: false,
        ..
    } = fixture.settled()
    else {
        panic!("opened")
    };
    let after = snapshot(&fixture.service);
    assert_eq!(
        after.navigation.workspace(&created).unwrap().project_id,
        None
    );
    assert_eq!(
        after.navigation.projects, before.navigation.projects,
        "no Project is inferred from the repository"
    );
    assert_eq!(
        after
            .navigation
            .workspace_directory(&created)
            .unwrap()
            .path
            .as_str(),
        r"C:\new-checkout",
        "the Git-reported `C:/new-checkout` is recorded as Windows spells it"
    );
}

#[test]
fn delayed_worktree_result_cannot_resurrect_a_closed_or_closing_source() {
    for publish_close in [false, true] {
        let mut fixture = Fixture::with_close_owner(false);
        let source = fixture.workspace.clone();
        assert!(matches!(
            fixture.start(open(&source)),
            Outcome::Available { .. }
        ));
        fixture.finish_job(checkout(false));
        let preparing = fixture.receive();
        fixture.reply(
            &preparing,
            WorktreeMutationOutcome::Start(WorktreeMutationStartOutcome::Accepted),
        );
        let completion = fixture.receive();
        {
            let mut coordinator = fixture.service.coordinator.lock().unwrap();
            let owner = coordinator.worktree_authority().unwrap();
            let grant = WorkbenchGrant::manage_navigation(owner.session_id().clone())
                .with_terminal_lifecycle();
            let close = WorkbenchCommand {
                protocol_version: ProtocolVersion,
                request_id: id(200),
                session_id: owner.session_id().clone(),
                expected_revision: owner.snapshot().revision,
                action: WorkbenchAction::WorkspaceClose {
                    workspace_id: source.clone(),
                    leave_confirmed: false,
                },
            };
            let now = Instant::now();
            let WorkbenchWorkspaceCloseBegin::Admitted(admission) =
                owner.begin_workspace_close(Some(&grant), close.clone())
            else {
                panic!("close")
            };
            let WorkbenchTabCloseResolution::Primary(primary) =
                admission.resolve_after_composition()
            else {
                panic!("primary")
            };
            let WorkbenchTabClosePreparation::Prepared(prepared) =
                primary.finish_members(vec![], now)
            else {
                panic!("prepared")
            };
            let _accepted = prepared.commit();
            if publish_close {
                owner
                    .next_terminal_tab_close_step_target(&close.request_id, now)
                    .unwrap();
                let _closed = owner
                    .prepare_terminal_tab_close_publication(&close.request_id, now)
                    .unwrap()
                    .commit();
            }
        }
        let before_completion = snapshot(&fixture.service);
        assert_eq!(
            before_completion.navigation.workspace(&source).is_none(),
            publish_close
        );
        fixture.reply(
            &completion,
            WorktreeMutationOutcome::Poll(WorktreeMutationPollOutcome::Completed(opened())),
        );
        assert!(matches!(
            fixture.settled(),
            Status::Failed {
                reason: Failure::SourceChanged {},
                resumable: false,
                ..
            }
        ));
        assert_eq!(snapshot(&fixture.service), before_completion);
        fixture
            .peer
            .set_read_timeout(Some(Duration::from_millis(50)))
            .unwrap();
        assert!(
            fixture.next_request().is_err(),
            "no first shell or replacement source may be launched"
        );
    }
}
