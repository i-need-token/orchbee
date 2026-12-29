use super::super::WorkbenchGrant;
use super::*;
use crate::test_support::WorkbenchFixture;
use orchbee_workbench_protocol::{
    LaunchProfileSelector, WebContentProfileChoice, WorkbenchAction, WorkbenchCommand,
    WorkbenchCommandOutcome, WorkbenchLabel, WorkbenchRequest, WorkbenchRequestId,
    WorkbenchResponse, WorkbenchWebOpenDestination,
};
use serde_json::{Value, json};

mod agent_sessions;
mod directories;
mod ended;
mod navigation;
mod restore;
mod split_ratios;

#[test]
fn admission_validates_the_complete_graph_before_runtime_reconstruction() {
    let bytes = checkpoint();
    let admitted = WorkbenchCheckpoint::parse(&bytes).unwrap();
    let authority = admitted.reconstruct(session(300), &worker(400)).unwrap();
    assert_eq!(authority.snapshot(), restore(&bytes).unwrap().snapshot());
    assert_eq!(authority.catalog, restore(&bytes).unwrap().catalog);
    let invalid_graph =
        changed(|value| value["terminalContexts"][0]["terminalContextId"] = json!(identity(900)));
    assert!(WorkbenchCheckpoint::parse(&invalid_graph).is_err());
    assert!(WorkbenchCheckpoint::parse(b"{}").is_err());
    let unsupported = changed(|value| value["version"] = json!(VERSION + 1));
    assert_eq!(
        WorkbenchCheckpoint::parse(&unsupported).err(),
        Some(WorkbenchCheckpointError::UnsupportedVersion(VERSION + 1))
    );
}

/// A random Project identity, the form this build gives every Project.
fn project(value: u128) -> String {
    identity(RANDOM_PROJECT_FLOOR | value)
}

fn session(value: u128) -> SessionId {
    SessionId::parse(&identity(value)).unwrap()
}

fn worker(value: u128) -> WorkerId {
    WorkerId::parse(&identity(value)).unwrap()
}

fn presentation(id: u128, owner: &WorkerId, bound: bool) -> Value {
    json!({
        "binding": bound.then(|| json!({"workerId": owner, "terminalId": identity(id + 100)})),
        "customLabel": format!("自定义 {id}"),
        "label": format!("shell {id}"),
        "presentationId": identity(id),
    })
}

fn graph(session_id: SessionId, owner: &WorkerId, bound: bool, revision: u64) -> Value {
    json!({
        "kind": "workbench.snapshot", "protocolVersion": 1,
        "sessionId": session_id, "revision": revision.to_string(),
        "navigation": {
            "projects": [{"projectId": project(2), "label": "项目"}],
            "directories": [{"directoryId": identity(3), "workerId": owner, "path": "C:\\work space\\项目"}],
            "workspaces": [{"workspaceId": identity(4), "projectId": project(2), "label": "workspace", "primaryDirectoryId": identity(3), "terminalContextId": identity(5)}],
            "workspaceOrder": [identity(4)]
        },
        "terminalContexts": [
            {"terminalContextId": identity(5),
             "groups": [{"groupId": identity(6), "label": "group", "color": "cyan"}],
             "tabs": [{"tabId": identity(7), "label": "tab", "automaticLabel": true,
                "groupId": null, "pinned": true,
                "root": {"kind": "split", "splitId": identity(8), "orientation": "horizontal",
                    "children": [
                        {"slotId": identity(9), "node": {"kind": "panel", "panelId": identity(10),
                            "primaryPresentation": presentation(11, owner, bound),
                            "childPresentations": [presentation(15, owner, bound)]}},
                        {"slotId": identity(12), "node": {"kind": "split", "splitId": identity(19), "orientation": "vertical",
                            "children": [
                                {"slotId": identity(20), "node": {"kind": "panel", "panelId": identity(13),
                                    "primaryPresentation": presentation(14, owner, bound), "childPresentations": []}},
                                {"slotId": identity(21), "node": {"kind": "panel", "panelId": identity(22),
                                    "primaryPresentation": presentation(23, owner, bound), "childPresentations": []}}
                            ]}}
                    ]}
             }, {"tabId": identity(16), "label": "grouped tab", "groupId": identity(6), "pinned": false,
                "root": {"kind": "panel", "panelId": identity(17),
                    "primaryPresentation": presentation(18, owner, bound), "childPresentations": []}}]}
        ]
    })
}

fn fixture() -> WorkbenchAuthority {
    let mut authority = WorkbenchAuthority::workspace_fixture(session(100)).unwrap();
    authority.projection = WorkbenchProjectionStore::load(
        &serde_json::to_vec(&graph(session(100), &worker(200), true, 99)).unwrap(),
    )
    .unwrap();
    authority.last_identity = 40;
    authority.catalog_revision = 8;
    authority.catalog = [30, 31]
        .into_iter()
        .map(|counter| LaunchProfileEntry {
            profile_id: LaunchProfileId::parse(&format!("{}:{}", identity(100), identity(counter)))
                .unwrap(),
            name: LaunchProfileName::parse("same name").unwrap(),
            launch: LaunchSelection::new(
                r"C:\tools\pwsh.exe".to_owned(),
                vec![format!("arg {counter}")],
            )
            .unwrap(),
        })
        .collect();
    authority
}

fn checkpoint() -> Vec<u8> {
    fixture().checkpoint(&worker(200)).unwrap()
}

fn restore(encoded: &[u8]) -> Result<WorkbenchAuthority, WorkbenchCheckpointError> {
    WorkbenchAuthority::from_checkpoint(encoded, session(300), &worker(400))
}

fn command(authority: &mut WorkbenchAuthority, action: WorkbenchAction) -> WorkbenchCommandOutcome {
    let grant = WorkbenchGrant::manage_navigation(authority.session_id().clone());
    let request = WorkbenchRequest::Command(WorkbenchCommand {
        protocol_version: ProtocolVersion,
        session_id: authority.session_id().clone(),
        request_id: WorkbenchRequestId::parse(&identity(
            1_000 + u128::from(authority.snapshot().revision.value()),
        ))
        .unwrap(),
        expected_revision: authority.snapshot().revision,
        action,
    });
    let WorkbenchResponse::Command(result) =
        authority.execute(Some(&grant), request.try_into().unwrap())
    else {
        panic!("expected command result");
    };
    result.outcome
}

fn changed(edit: impl FnOnce(&mut Value)) -> Vec<u8> {
    let mut document: Value = serde_json::from_slice(&checkpoint()).unwrap();
    edit(&mut document);
    serde_json::to_vec(&document).unwrap()
}

#[test]
fn preserves_the_graph_and_profiles_without_retaining_process_authority() {
    let source = fixture();
    let before = source.snapshot().clone();
    let encoded = source.checkpoint(&worker(200)).unwrap();
    let restored = restore(&encoded).unwrap();
    let expected = WorkbenchProjectionStore::load(
        &serde_json::to_vec(&graph(session(300), &worker(400), false, 0)).unwrap(),
    )
    .unwrap();
    assert_eq!(restored.snapshot(), expected.snapshot());
    assert_eq!(source.snapshot(), &before);
    assert_eq!(source.catalog_revision, 8);
    assert_eq!(restored.catalog_revision, 0);
    assert!(restored.ledger.is_empty());
    assert_eq!(restored.ledger.bytes(), 0);
    assert_eq!(
        restored.projection.publications_since(
            WorkbenchRevision::new(u64::MAX),
            crate::PublicationReader::Full
        ),
        expected.publications_since(
            WorkbenchRevision::new(u64::MAX),
            crate::PublicationReader::Full
        )
    );
    assert_eq!(restored.event_journal().head().unwrap().sequence.value(), 0);
    assert_ne!(
        restored.event_journal().head().unwrap().epoch,
        source.event_journal().head().unwrap().epoch
    );
    assert!(!restored.retired);
    assert_eq!(restored.last_identity, 40);
    for (index, counter) in [30, 31].into_iter().enumerate() {
        assert_eq!(
            restored.catalog[index].profile_id.as_str(),
            format!("{}:{}", identity(300), identity(counter))
        );
        assert_eq!(restored.catalog[index].name.as_str(), "same name");
        assert_eq!(restored.catalog[index].launch, source.catalog[index].launch);
    }
    let text = String::from_utf8(encoded.clone()).unwrap();
    for omitted in [
        "workerId",
        "sessionId",
        "terminalId",
        "revision",
        "requestId",
        "profileId",
    ] {
        assert!(!text.contains(omitted), "checkpoint retained {omitted}");
    }
    assert_eq!(restored.checkpoint(&worker(400)).unwrap(), encoded);
}

/// A build that reads no later version refuses a whole document over a member it does not know, so
/// a page that shows a file, whose address is such a member, moves the document to version 7.
#[test]
fn a_page_that_shows_a_file_keeps_its_address_in_the_version_that_spells_it() {
    let mut source = fixture();
    let workspace = &source.snapshot().navigation.workspaces[0];
    let address = WebContentAddress::parse("file:///home/me/index.html");
    let (url, file_url) = address.clone().unwrap().members();
    let open = WorkbenchAction::WebContentOpen {
        workspace_id: workspace.workspace_id.clone(),
        machine: WorkbenchPlacement::Local,
        profile: WebContentProfileChoice::Default {},
        url,
        file_url,
        opener: None,
        adopt: None,
        destination: WorkbenchWebOpenDestination::NewTab {
            terminal_context_id: workspace.terminal_context_id.clone(),
            index: None,
        },
    };
    let outcome = command(&mut source, open);
    assert!(
        matches!(outcome, WorkbenchCommandOutcome::WebContentOpened { .. }),
        "{outcome:?}"
    );
    let encoded = source.checkpoint(&worker(200)).unwrap();
    let document: Value = serde_json::from_slice(&encoded).unwrap();
    assert_eq!(document["version"], json!(VERSION));
    let restored = restore(&encoded).unwrap();
    let addresses = restored
        .web_pages()
        .map(|page| page.address.clone())
        .collect::<Vec<_>>();
    assert_eq!(addresses, [address]);
}

/// Builds before the right-click owner was removed wrote it on every Panel; their
/// checkpoints keep restoring, the value is dropped, and only its two old values pass.
#[test]
fn restores_a_panel_right_click_written_by_earlier_builds_without_keeping_it() {
    let encoded = checkpoint();
    for value in ["orchbee", "panel"] {
        let earlier = changed(|document| {
            for path in [
                "/terminalContexts/0/tabs/0/root/children/0/node",
                "/terminalContexts/0/tabs/1/root",
            ] {
                document.pointer_mut(path).unwrap()["rightClick"] = json!(value);
            }
        });
        let restored = restore(&earlier).unwrap();
        assert_eq!(
            restored.snapshot(),
            restore(&encoded).unwrap().snapshot(),
            "{value}"
        );
        assert_eq!(restored.checkpoint(&worker(400)).unwrap(), encoded);
    }
    for value in [json!(null), json!("pane"), json!(1)] {
        assert!(
            restore(&changed(|document| {
                document
                    .pointer_mut("/terminalContexts/0/tabs/1/root")
                    .unwrap()["rightClick"] = value;
            }))
            .is_err()
        );
    }
}

/// Moves the terminal of the Panel at `pointer` into the `contents` list a development build
/// stacked there, in the order `contents` gives.
fn stack(document: &mut Value, pointer: &str, contents: impl FnOnce(Value) -> Vec<Value>) {
    let panel = document
        .pointer_mut(pointer)
        .and_then(Value::as_object_mut)
        .unwrap();
    let terminal = json!({
        "kind": "terminal",
        "primaryPresentation": panel.remove("primaryPresentation").unwrap(),
        "childPresentations": panel.remove("childPresentations").unwrap(),
    });
    panel.insert("contents".to_owned(), Value::Array(contents(terminal)));
}

/// A development build stacked several contents in a Panel. Reading keeps each Panel's first
/// content and opens every other as a Tab of its own right after that Panel's Tab, in order, grouped
/// and pinned as that Tab is, under identities after the last one; the next write spells the split.
#[test]
fn splits_the_contents_a_development_build_stacked_in_a_panel() {
    let file = |id: u128| {
        json!({"kind": "file", "contentId": identity(id), "editor": format!("editor {id}"),
            "label": format!("file {id}"), "machine": "local", "path": null})
    };
    let stacked = changed(|document| {
        document["version"] = json!(3);
        stack(
            document,
            "/terminalContexts/0/tabs/0/root/children/0/node",
            |terminal| vec![terminal, file(32)],
        );
        stack(document, "/terminalContexts/0/tabs/1/root", |terminal| {
            vec![file(33), file(34), terminal]
        });
    });
    let restored = restore(&stacked).unwrap();
    let tabs = &restored.snapshot().terminal_contexts[0].tabs;
    let held = tabs
        .iter()
        .map(|tab| {
            let contents = tab
                .root
                .panels()
                .into_iter()
                .map(|panel| {
                    panel
                        .presentations()
                        .map(|presentation| presentation.presentation_id.as_str())
                        .chain(panel.content.content_id().map(|content| content.as_str()))
                        .map(str::to_owned)
                        .collect::<Vec<_>>()
                })
                .collect::<Vec<_>>();
            (
                tab.group_id.as_ref().map(|group| group.as_str().to_owned()),
                tab.pinned,
                contents,
            )
        })
        .collect::<Vec<_>>();
    let ids = |values: &[u128]| {
        values
            .iter()
            .map(|value| identity(*value))
            .collect::<Vec<_>>()
    };
    let group = Some(identity(6));
    assert_eq!(
        held,
        [
            (None, true, vec![ids(&[11, 15]), ids(&[14]), ids(&[23])]),
            (None, true, vec![ids(&[32])]),
            (group.clone(), false, vec![ids(&[33])]),
            (group.clone(), false, vec![ids(&[34])]),
            (group, false, vec![ids(&[18])]),
        ]
    );
    assert_eq!(
        [&tabs[0].tab_id, &tabs[2].tab_id].map(|tab| tab.as_str().to_owned()),
        [identity(7), identity(16)]
    );
    let minted = [1, 3, 4]
        .into_iter()
        .flat_map(|index| {
            let tab = &tabs[index];
            [tab.tab_id.as_str(), tab.root.panels()[0].panel_id.as_str()].map(str::to_owned)
        })
        .collect::<BTreeSet<_>>();
    assert_eq!(minted, (41..=46).map(identity).collect());
    let written = restored.checkpoint(&worker(400)).unwrap();
    assert_eq!(restore(&written).unwrap().snapshot(), restored.snapshot());
    for contents in [|_| vec![], |terminal| vec![terminal]] as [fn(Value) -> Vec<Value>; 2] {
        let invalid = changed(|document| {
            stack(document, "/terminalContexts/0/tabs/1/root", contents);
        });
        assert!(restore(&invalid).is_err());
    }
}

#[test]
fn preserves_deleted_identity_high_water_and_rejects_exhaustion() {
    let mut restored = restore(&checkpoint()).unwrap();
    let outcome = command(
        &mut restored,
        WorkbenchAction::WorkspaceCreate {
            label: WorkbenchLabel::parse("new workspace").unwrap(),
            project_id: None,
        },
    );
    let WorkbenchCommandOutcome::WorkspaceCreated { workspace_id, .. } = outcome else {
        panic!("expected Workspace creation");
    };
    assert_eq!(workspace_id.as_str(), identity(41));
    // The counter ends below the random Project range.
    let mut exhausted = restore(&changed(|value| {
        value["lastIdentity"] = json!(identity(RANDOM_PROJECT_FLOOR - 1))
    }))
    .unwrap();
    assert!(matches!(
        command(
            &mut exhausted,
            WorkbenchAction::WorkspaceCreate {
                label: WorkbenchLabel::parse("cannot allocate").unwrap(),
                project_id: None,
            }
        ),
        WorkbenchCommandOutcome::Rejected {
            reason: orchbee_workbench_protocol::WorkbenchRejectionReason::IdentityExhausted,
            ..
        }
    ));
}

#[test]
fn deleted_profile_is_not_resurrected_and_its_counter_is_not_reused() {
    let mut source = WorkbenchAuthority::new(session(100)).unwrap();
    source.seed_fixture_workspace(worker(200));
    let action = || WorkbenchAction::LaunchProfileCreate {
        name: LaunchProfileName::parse("profile").unwrap(),
        launch: LaunchSelection::new(r"C:\tools\pwsh.exe".to_owned(), vec![]).unwrap(),
    };
    let WorkbenchCommandOutcome::LaunchProfileCreated {
        profile_id: deleted,
        ..
    } = command(&mut source, action())
    else {
        panic!("expected profile creation");
    };
    command(
        &mut source,
        WorkbenchAction::LaunchProfileDelete {
            selector: LaunchProfileSelector::parse(deleted.as_str()).unwrap(),
        },
    );
    let mut restored = restore(&source.checkpoint(&worker(200)).unwrap()).unwrap();
    assert!(!source.ledger.is_empty());
    assert!(restored.ledger.is_empty());
    assert!(restored.catalog.is_empty());
    let WorkbenchCommandOutcome::LaunchProfileCreated { profile_id, .. } =
        command(&mut restored, action())
    else {
        panic!("expected restored profile creation");
    };
    // The fixture Workspace consumes identities first; restoration keeps the deleted high water.
    let (_, deleted_counter) = deleted.as_str().split_once(':').unwrap();
    let deleted_counter = u128::from_str_radix(deleted_counter, 16).unwrap();
    assert_eq!(
        profile_id.as_str(),
        format!("{}:{}", identity(300), identity(deleted_counter + 1))
    );
}

#[test]
fn restores_actual_committed_membership_with_new_grants_and_an_empty_journal() {
    let mut source = WorkbenchAuthority::new(session(100)).unwrap();
    source.seed_fixture_workspace(worker(200));
    let membership = source
        .prepare_fixture_tab(orchbee_workbench_protocol::PresentationBinding {
            terminal_id: orchbee_workbench_protocol::TerminalId::parse(&identity(900)).unwrap(),
            worker_id: worker(200),
        })
        .unwrap()
        .commit()
        .metadata()
        .clone();
    command(
        &mut source,
        WorkbenchAction::ProjectCreate {
            label: WorkbenchLabel::parse("retained project").unwrap(),
            project_id: None,
        },
    );
    let mut restored = restore(&source.checkpoint(&worker(200)).unwrap()).unwrap();
    let retained = &restored.snapshot().terminal_contexts[0].tabs[0];
    assert_eq!(&retained.tab_id, membership.tab_id());
    let PanelNode::Panel(found_panel) = &retained.root else {
        panic!("expected initial_workspace panel");
    };
    let Some(found_terminal) = found_panel.sole_terminal() else {
        panic!("expected initial_workspace panel");
    };
    let primary_presentation = &found_terminal.primary_presentation;
    assert!(primary_presentation.binding.is_none());
    assert_eq!(
        &primary_presentation.presentation_id,
        membership.presentation_id()
    );
    assert_eq!(
        restored.snapshot().navigation.projects[0].label,
        "retained project"
    );
    let fresh_projection = WorkbenchProjectionStore::load(
        &serialize_document(&WorkbenchProtocolDocument::Snapshot(
            restored.snapshot().clone(),
        ))
        .unwrap(),
    )
    .unwrap();
    assert_eq!(restored.projection.snapshot(), fresh_projection.snapshot());
    assert_eq!(
        restored.projection.publications_since(
            WorkbenchRevision::new(u64::MAX),
            crate::PublicationReader::Full
        ),
        fresh_projection.publications_since(
            WorkbenchRevision::new(u64::MAX),
            crate::PublicationReader::Full
        )
    );
    assert_eq!(restored.event_journal().head().unwrap().sequence.value(), 0);
    let before = restored.snapshot().clone();
    let request = WorkbenchRequest::Command(WorkbenchCommand {
        protocol_version: ProtocolVersion,
        session_id: restored.session_id().clone(),
        request_id: WorkbenchRequestId::parse(&identity(77)).unwrap(),
        expected_revision: WorkbenchRevision::new(0),
        action: WorkbenchAction::ProjectCreate {
            label: WorkbenchLabel::parse("stale grant").unwrap(),
            project_id: None,
        },
    });
    let response = restored.execute(
        Some(&WorkbenchGrant::manage_navigation(session(100))),
        request.try_into().unwrap(),
    );
    assert!(matches!(
        response,
        WorkbenchResponse::Command(orchbee_workbench_protocol::WorkbenchCommandResult {
            outcome: WorkbenchCommandOutcome::Denied {},
            ..
        })
    ));
    assert_eq!(restored.snapshot(), &before);
    assert!(matches!(
        command(
            &mut restored,
            WorkbenchAction::ProjectCreate {
                label: WorkbenchLabel::parse("fresh grant").unwrap(),
                project_id: None,
            }
        ),
        WorkbenchCommandOutcome::ProjectCreated { .. }
    ));
}

#[test]
fn capture_refuses_foreign_directories_primary_and_child_presentations() {
    let paths = [
        "/navigation/directories/0/workerId",
        "/terminalContexts/0/tabs/0/root/children/0/node/primaryPresentation/binding/workerId",
        "/terminalContexts/0/tabs/0/root/children/0/node/childPresentations/0/binding/workerId",
    ];
    for path in paths {
        let mut source = fixture();
        let mut value = graph(session(100), &worker(200), true, 99);
        *value.pointer_mut(path).unwrap() = json!(identity(500));
        source.projection =
            WorkbenchProjectionStore::load(&serde_json::to_vec(&value).unwrap()).unwrap();
        let before = source.snapshot().clone();
        assert_eq!(
            source.checkpoint(&worker(200)),
            Err(WorkbenchCheckpointError::ForeignWorker)
        );
        assert_eq!(source.snapshot(), &before);
    }
}

#[test]
fn a_retired_authority_still_gives_the_layout_it_committed() {
    let mut source = fixture();
    let before = source.checkpoint(&worker(200)).unwrap();
    source.retired = true;
    let kept = source.checkpoint(&worker(200)).unwrap();
    assert_eq!(kept, before);
    restore(&kept).unwrap();
}

#[test]
fn rejects_missing_unknown_duplicate_and_unsupported_fields() {
    for field in [
        "schema",
        "version",
        "lastIdentity",
        "navigation",
        "terminalContexts",
        "profiles",
        "terminalDirectories",
    ] {
        assert!(
            restore(&changed(|value| {
                value.as_object_mut().unwrap().remove(field);
            }))
            .is_err(),
            "missing {field}"
        );
    }
    // The one omittable field: an omitted Agent session list reads as no references.
    assert!(
        restore(&changed(|value| {
            value.as_object_mut().unwrap().remove("agentSessions");
        }))
        .is_ok()
    );
    for (path, field) in [
        ("/terminalContexts/0/tabs/1", "automaticLabel"),
        ("/terminalContexts/0/tabs/0", "groupId"),
        ("/terminalContexts/0/tabs/0/root", "ratio"),
        (
            "/terminalContexts/0/tabs/1/root/primaryPresentation",
            "binding",
        ),
        (
            "/terminalContexts/0/tabs/1/root/primaryPresentation",
            "customLabel",
        ),
    ] {
        assert!(
            restore(&changed(|value| {
                assert!(
                    value
                        .pointer_mut(path)
                        .unwrap()
                        .as_object_mut()
                        .unwrap()
                        .remove(field)
                        .is_some()
                );
            }))
            .is_err(),
            "missing {path}/{field}"
        );
    }
    assert!(restore(&changed(|value| value["sessionId"] = json!(identity(100)))).is_err());
    assert!(restore(&changed(|value| value["schema"] = json!("another.schema"))).is_err());
    assert_eq!(
        restore(&changed(|value| value["version"] = json!(VERSION + 1))).err(),
        Some(WorkbenchCheckpointError::UnsupportedVersion(VERSION + 1))
    );
    let encoded = String::from_utf8(checkpoint()).unwrap();
    for (needle, replacement) in [
        (
            "\"schema\":\"orchbee.workbench.checkpoint\"",
            "\"schema\":\"orchbee.workbench.checkpoint\",\"schema\":\"orchbee.workbench.checkpoint\"",
        ),
        ("\"binding\":null", "\"binding\":null,\"binding\":null"),
        (
            "\"name\":\"same name\"",
            "\"name\":\"same name\",\"name\":\"same name\"",
        ),
    ] {
        assert!(encoded.contains(needle));
        assert!(
            restore(encoded.replacen(needle, replacement, 1).as_bytes()).is_err(),
            "duplicate {needle}"
        );
    }
}

#[test]
fn recent_agents_round_trip_with_and_without_the_list() {
    let source = fixture();
    let recent = ["codex", "claude-code"].map(|id| AgentStartSelector::parse(id).unwrap());
    let encoded = source
        .checkpoint_with_recent_agents(&worker(200), &[], None, None, &recent)
        .unwrap();
    let admitted = WorkbenchCheckpoint::parse(&encoded).unwrap();
    assert_eq!(admitted.recent_agents(), recent);
    let restored = admitted.reconstruct(session(300), &worker(400)).unwrap();
    assert_eq!(
        restored
            .checkpoint_with_recent_agents(&worker(400), &[], None, None, &recent)
            .unwrap(),
        encoded
    );
    // Without a list the writer still emits one, empty, and an omitted one reads as empty.
    let empty: Value = serde_json::from_slice(&checkpoint()).unwrap();
    assert_eq!(empty["recentAgents"], json!([]));
    let omitted = changed(|value| {
        value.as_object_mut().unwrap().remove("recentAgents");
    });
    let admitted = WorkbenchCheckpoint::parse(&omitted).unwrap();
    assert!(admitted.recent_agents().is_empty());
    assert_eq!(
        admitted
            .reconstruct(session(300), &worker(400))
            .unwrap()
            .snapshot(),
        restore(&checkpoint()).unwrap().snapshot()
    );
    // A present list is strict.
    let nine = &orchbee_agent_observation_protocol::STARTABLE_AGENT_PROVIDER_IDS[..9];
    for list in [
        json!(null),
        json!(["codex", "codex"]),
        json!(["not-an-agent"]),
        json!(nine),
    ] {
        let encoded = changed(|value| value["recentAgents"] = list.clone());
        assert!(WorkbenchCheckpoint::parse(&encoded).is_err(), "{list}");
    }
    assert_eq!(
        source
            .checkpoint_with_recent_agents(&worker(200), &[], None, None, &[recent[0], recent[0]])
            .err(),
        Some(WorkbenchCheckpointError::InvalidDocument)
    );
}

#[test]
fn refuses_injected_bindings_and_workers_in_retained_configuration() {
    let primary = "/terminalContexts/0/tabs/0/root/children/0/node/primaryPresentation/binding";
    let child = "/terminalContexts/0/tabs/0/root/children/0/node/childPresentations/0/binding";
    for path in [primary, child] {
        let encoded = changed(|value| {
            *value.pointer_mut(path).unwrap() =
                json!({"workerId": identity(400), "terminalId": identity(800)})
        });
        assert_eq!(
            restore(&encoded).err(),
            Some(WorkbenchCheckpointError::TerminalBinding)
        );
    }
    assert!(
        restore(&changed(
            |value| value["navigation"]["directories"][0]["workerId"] = json!(identity(200))
        ))
        .is_err()
    );
}

#[test]
fn refuses_invalid_membership_paths_launches_and_allocation_counters() {
    for (path, value) in [
        (
            "/navigation/workspaces/0/primaryDirectoryId",
            json!(identity(900)),
        ),
        ("/navigation/directories/0/path", json!("relative")),
        ("/terminalContexts/0/tabs/0/groupId", json!(identity(900))),
        (
            "/terminalContexts/0/tabs/0/root/children/0/node/panelId",
            json!(identity(3)),
        ),
        ("/profiles/0/counter", json!(identity(3))),
        ("/profiles/1/counter", json!(identity(30))),
        ("/profiles/1/counter", json!(identity(41))),
        ("/profiles/0/name", json!("")),
        ("/profiles/0/launch/exec", json!("")),
        ("/lastIdentity", json!(identity(15))),
        ("/lastIdentity", json!(identity(0))),
        ("/lastIdentity", json!("FFFFFFFFFFFFFFFFFFFFFFFFFFFFFFFF")),
        ("/lastIdentity", json!(identity(RANDOM_PROJECT_FLOOR))),
        ("/lastIdentity", json!(40)),
    ] {
        let encoded = changed(|document| *document.pointer_mut(path).unwrap() = value);
        assert!(restore(&encoded).is_err(), "accepted invalid {path}");
    }
}

#[test]
fn enforces_checkpoint_and_catalog_limits() {
    let mut exact = checkpoint();
    exact.resize(MAXIMUM_WORKBENCH_CHECKPOINT_BYTES, b' ');
    assert!(restore(&exact).is_ok());
    exact.push(b' ');
    assert_eq!(
        restore(&exact).err(),
        Some(WorkbenchCheckpointError::EncodedTooLarge {
            actual: MAXIMUM_WORKBENCH_CHECKPOINT_BYTES + 1,
            maximum: MAXIMUM_WORKBENCH_CHECKPOINT_BYTES,
        })
    );
    for count in [64, 65] {
        let entries = (0..count)
            .map(|index| {
                json!({
                    "counter": identity(100 + index), "name": "profile",
                    "launch": {"exec": r"C:\tools\pwsh.exe", "args": []},
                })
            })
            .collect::<Vec<_>>();
        let encoded = changed(|value| {
            value["lastIdentity"] = json!(identity(200));
            value["profiles"] = json!(entries);
        });
        assert_eq!(restore(&encoded).is_ok(), count == 64);
    }
    let mut source = fixture();
    source.last_identity = 200;
    source.catalog = (100..164)
        .map(|counter| LaunchProfileEntry {
            profile_id: LaunchProfileId::parse(&format!("{}:{}", identity(100), identity(counter)))
                .unwrap(),
            name: LaunchProfileName::parse("profile").unwrap(),
            launch: LaunchSelection::new(
                r"C:\tools\pwsh.exe".to_owned(),
                vec!["\u{1}".repeat(1_600)],
            )
            .unwrap(),
        })
        .collect();
    assert_eq!(
        source.checkpoint(&worker(200)),
        Err(WorkbenchCheckpointError::InvalidCatalog)
    );
    let oversized_catalog =
        changed(|value| {
            value["lastIdentity"] = json!(identity(200));
            value["profiles"] =
                json!((100..164).map(|counter| json!({
            "counter": identity(counter), "name": "profile",
            "launch": {"exec": r"C:\tools\pwsh.exe", "args": ["\u{1}".repeat(1_600)]},
        })).collect::<Vec<_>>());
        });
    assert_eq!(
        restore(&oversized_catalog).err(),
        Some(WorkbenchCheckpointError::InvalidCatalog)
    );
}

#[test]
fn retains_shared_projection_size_limit_and_rejects_foreign_profile_identity() {
    let oversized_graph = changed(|value| {
        value["lastIdentity"] = json!(identity(1_000));
        value["navigation"]["directories"] =
            json!((100..356).map(|counter| json!({
            "directoryId": identity(counter), "path": format!("C:\\{}", "x".repeat(4_093)),
        })).collect::<Vec<_>>());
        value["navigation"]["workspaces"][0]["primaryDirectoryId"] = json!(identity(100));
    });
    assert!(matches!(
        restore(&oversized_graph),
        Err(WorkbenchCheckpointError::InvalidProjection(
            ContractError::EncodedValueTooLarge { .. }
        ))
    ));
    let mut source = fixture();
    source.catalog[0].profile_id =
        LaunchProfileId::parse(&format!("{}:{}", identity(999), identity(30))).unwrap();
    assert_eq!(
        source.checkpoint(&worker(200)),
        Err(WorkbenchCheckpointError::InvalidIdentity)
    );
}

#[test]
fn workspace_order_survives_checkpoint_and_invalid_permutations_are_refused() {
    let mut owner = fixture();
    let project_id = owner.snapshot().navigation.projects[0].project_id.clone();
    let added = command(
        &mut owner,
        WorkbenchAction::WorkspaceCreate {
            project_id: Some(project_id),
            label: WorkbenchLabel::parse("second").unwrap(),
        },
    );
    let WorkbenchCommandOutcome::WorkspaceCreated { workspace_id, .. } = added else {
        panic!("workspace")
    };
    let result = command(
        &mut owner,
        WorkbenchAction::WorkspaceMove {
            workspace_id: workspace_id.clone(),
            insert_index: orchbee_workbench_protocol::WorkbenchWorkspaceInsertIndex::new(0)
                .unwrap(),
        },
    );
    assert!(matches!(
        result,
        WorkbenchCommandOutcome::WorkspacesReordered { .. }
    ));
    let bytes = owner.checkpoint(&worker(200)).unwrap();
    let recovered = restore(&bytes).unwrap();
    assert_eq!(
        recovered.snapshot().navigation.workspace_order,
        owner.snapshot().navigation.workspace_order
    );
    assert_eq!(
        recovered
            .snapshot()
            .navigation
            .ordered_workspaces()
            .unwrap()[0]
            .1
            .workspace_id,
        workspace_id
    );
    for order in [
        json!([identity(4)]),
        json!([identity(4), identity(4)]),
        json!([identity(4), identity(900)]),
    ] {
        let mut value: Value = serde_json::from_slice(&bytes).unwrap();
        value["navigation"]["workspaceOrder"] = order;
        assert!(WorkbenchCheckpoint::parse(&serde_json::to_vec(&value).unwrap()).is_err());
    }
}
