use super::*;
use crate::{
    workbench_service::{WorkbenchExecution, WorkbenchPolicy, WorkbenchService},
    worker_registry::WorkerRegistry,
};
use orchbee_capability_node_protocol::LaunchSelection;
use orchbee_workbench_protocol::{WorkbenchRequest, WorkbenchResponse};
use serde_json::{Value, json};
use std::{
    path::PathBuf,
    sync::{
        Arc, Mutex,
        atomic::{AtomicUsize, Ordering},
    },
    time::{SystemTime, UNIX_EPOCH},
};

struct Fixture(PathBuf);
impl Drop for Fixture {
    fn drop(&mut self) {
        std::fs::remove_dir_all(&self.0).unwrap();
    }
}
impl Fixture {
    fn file(&self) -> PathBuf {
        self.0.join("config.toml")
    }
    fn load(&self) -> orchbee_local_runtime::UserSettingsLoad {
        orchbee_local_runtime::read_user_settings_at(
            &orchbee_local_runtime::SettingsLocation::single(Some(self.file()), false),
            |_| None,
        )
        .unwrap()
    }
}

fn private_root() -> Fixture {
    // The product reaches this folder through the canonical data root; macOS's temporary folder
    // sits behind /var.
    #[cfg(unix)]
    let parent = std::env::temp_dir().canonicalize().unwrap();
    #[cfg(windows)]
    let parent = std::env::temp_dir();
    // Tests run in parallel and may read the same clock value, so a counter keeps names apart.
    static NEXT: AtomicUsize = AtomicUsize::new(0);
    let root = parent.join(format!(
        "orchbee-session-settings-{}-{}-{}",
        std::process::id(),
        NEXT.fetch_add(1, Ordering::Relaxed),
        SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos()
    ));
    std::fs::create_dir(&root).unwrap();
    #[cfg(unix)]
    {
        use std::os::unix::fs::PermissionsExt;
        std::fs::set_permissions(&root, std::fs::Permissions::from_mode(0o700)).unwrap();
    }
    Fixture(root)
}

#[test]
fn settings_dispatch_checks_permission_and_session_before_file_access() {
    let fixture = private_root();
    let service = Arc::new(LocalTerminalService::from_identity(
        Arc::new(Mutex::new(WorkerRegistry::new())),
        Ok(
            orchbee_workbench_protocol::SessionId::parse("11111111111111111111111111111111")
                .unwrap(),
        ),
    ));
    service.install_configuration(&fixture.load()).unwrap();
    assert!(service.install_configuration(&fixture.load()).is_err());
    let dispatch = |allowed, session, operation: Value| {
        let workbench = WorkbenchService::new(
            WorkbenchPolicy {
                read: allowed,
                manage_navigation: allowed,
                associate_directory: false,
                create_terminal: false,
                manage_terminal_lifecycle: false,
            },
            service.clone(),
        );
        let request: SettingsRequest = serde_json::from_value(json!({"protocolVersion": 1,
            "requestId": "22222222222222222222222222222222", "sessionId": session, "operation": operation})).unwrap();
        request.validate().unwrap();
        let WorkbenchExecution::Response(WorkbenchResponse::Settings(result)) =
            workbench.execute(WorkbenchRequest::Settings(request.clone()))
        else {
            panic!("settings receipt");
        };
        assert_eq!(result.request_id, request.request_id);
        result.outcome
    };
    let session = "11111111111111111111111111111111";
    assert_eq!(
        dispatch(false, session, json!({"kind":"read"})),
        Outcome::refused(SettingsRefusal::Denied)
    );
    assert_eq!(
        dispatch(
            true,
            "33333333333333333333333333333333",
            json!({"kind":"read"})
        ),
        Outcome::refused(SettingsRefusal::SessionMismatch)
    );
    assert!(!fixture.file().exists());
    let Outcome::Current { snapshot } = dispatch(true, session, json!({"kind":"read"})) else {
        panic!("read");
    };
    assert_eq!(
        snapshot.file,
        orchbee_workbench_protocol::SettingsFile::Missing {}
    );
    let request = json!({"kind":"edit", "changes":[{"key":"appearance.mode","value":"dark"}]});
    assert_eq!(
        dispatch(false, session, request),
        Outcome::refused(SettingsRefusal::Denied)
    );
    // An admitted edit reaches the editor, which refuses an unknown key before opening any file.
    let unknown = json!({"kind":"edit", "changes":[{"key":"appearance.unknown","value":true}]});
    assert!(matches!(
        dispatch(true, session, unknown),
        Outcome::Refused {
            reason: SettingsRefusal::UnknownKey,
            ..
        }
    ));
    assert!(!fixture.file().exists());
}

#[test]
fn launch_capture_reads_the_session_settings_and_refuses_before_configuration() {
    let fixture = private_root();
    let service = LocalTerminalService::from_identity(
        Arc::new(Mutex::new(WorkerRegistry::new())),
        Ok(
            orchbee_workbench_protocol::SessionId::parse("11111111111111111111111111111111")
                .unwrap(),
        ),
    );
    let executable = if cfg!(windows) {
        "C:/tools/shell.exe"
    } else {
        "/bin/sh"
    };
    let explicit = LaunchSelection::new(executable.into(), Vec::new()).unwrap();
    let captured = |selection| match service.launch_capture().preferences(selection) {
        LaunchPreferences::Available(captured) => Some(captured),
        LaunchPreferences::Unavailable => None,
        LaunchPreferences::Absent => panic!("a Session always states its capture"),
    };
    assert_eq!(captured(None), None);
    assert_eq!(captured(Some(&explicit)), None);

    std::fs::write(fixture.file(), "[appearance]\nmode = \"dark\"\n").unwrap();
    service.install_configuration(&fixture.load()).unwrap();
    let default = captured(None).unwrap();
    // No profile is configured, so the built-in one starts: a login shell on macOS only.
    assert_eq!(
        default.program(),
        Some(&DefaultLaunchProgram::SystemShell {
            login: cfg!(target_os = "macos")
        })
    );
    assert_eq!(
        default.colors(),
        Some(TerminalLaunchColors {
            foreground: 0xd4d4d4,
            background: 0x1e1e1e,
            dark: true,
        })
    );
    assert_eq!(default.scrollback_bytes(), 10_000_000);
    // One read serves both: an explicit selection keeps the colors and scrollback, never a program.
    let explicit = captured(Some(&explicit)).unwrap();
    assert_eq!(explicit.program(), None);
    assert_eq!(explicit.colors(), default.colors());
    assert_eq!(explicit.scrollback_bytes(), default.scrollback_bytes());
}

#[test]
fn another_machine_starts_a_system_shell_in_place_of_a_custom_default_profile() {
    let executable = if cfg!(windows) {
        "C:/tools/nu.exe"
    } else {
        "/usr/local/bin/nu"
    };
    let mut values = UserSettingsValues::default();
    let unusual_shell = UserLaunchCommand::SystemShell {
        login: !cfg!(target_os = "macos"),
    };
    values.launch_profiles.profiles.extend([
        orchbee_workbench_protocol::UserLaunchProfile {
            id: "nu".into(),
            name: Some("Nu".into()),
            command: UserLaunchCommand::CustomExecutable {
                executable: executable.into(),
                arguments: Vec::new(),
            },
        },
        orchbee_workbench_protocol::UserLaunchProfile {
            id: "shell".into(),
            name: Some("Shell".into()),
            command: unusual_shell,
        },
    ]);
    let machine =
        orchbee_workbench_protocol::WorkbenchMachineId::parse(&format!("{:032x}", 7)).unwrap();
    let program = |values: &UserSettingsValues, machine| {
        let settings = orchbee_local_runtime::UserSettings {
            values: values.clone(),
            ..Default::default()
        };
        match launch_capture(&settings)
            .placed_on(machine)
            .preferences(None)
        {
            LaunchPreferences::Available(preferences) => preferences.program().cloned(),
            LaunchPreferences::Unavailable | LaunchPreferences::Absent => {
                panic!("valid settings capture a launch")
            }
        }
    };
    // A custom default profile names a program of this computer, so another machine starts the
    // built-in System shell profile in its place.
    values.launch_profiles.default_profile_id = "nu".into();
    assert!(matches!(
        program(&values, None),
        Some(DefaultLaunchProgram::Custom(_))
    ));
    assert_eq!(
        program(&values, Some(&machine)),
        Some(DefaultLaunchProgram::SystemShell {
            login: cfg!(target_os = "macos")
        })
    );
    // A System shell default profile starts there as it is.
    values.launch_profiles.default_profile_id = "shell".into();
    assert_eq!(
        program(&values, Some(&machine)),
        Some(DefaultLaunchProgram::SystemShell {
            login: !cfg!(target_os = "macos")
        })
    );
}

/// `appearance.file_bar.position` in the Session's settings places a new Workspace's File Bar, from
/// startup and after an edit; a Workspace already open keeps its own.
#[test]
fn a_new_workspace_puts_its_file_bar_where_the_session_settings_say() {
    use orchbee_workbench_protocol::{
        AreaNode, SnapshotReadIntent, WorkbenchAction, WorkbenchCommand, WorkbenchCommandOutcome,
        WorkbenchCommandResult, WorkbenchLabel, WorkbenchRequestId, WorkbenchSnapshotOutcome,
        WorkbenchSnapshotResult, WorkspaceLayout,
    };
    let fixture = private_root();
    let session =
        orchbee_workbench_protocol::SessionId::parse("11111111111111111111111111111111").unwrap();
    let service = LocalTerminalService::from_identity(
        Arc::new(Mutex::new(WorkerRegistry::new())),
        Ok(session.clone()),
    );
    std::fs::write(
        fixture.file(),
        "[appearance.file_bar]\nposition = \"left\"\n",
    )
    .unwrap();
    service.install_configuration(&fixture.load()).unwrap();
    let snapshot = || {
        let read = WorkbenchRequest::SnapshotRead(SnapshotReadIntent {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse("44444444444444444444444444444444").unwrap(),
        });
        let Some(WorkbenchResponse::Snapshot(WorkbenchSnapshotResult {
            outcome: WorkbenchSnapshotOutcome::Available { snapshot },
            ..
        })) = service.execute_workbench(read.try_into().unwrap(), false)
        else {
            panic!("snapshot");
        };
        snapshot
    };
    let create = |request_id: &str| {
        let command = WorkbenchCommand {
            protocol_version: ProtocolVersion,
            request_id: WorkbenchRequestId::parse(request_id).unwrap(),
            session_id: session.clone(),
            expected_revision: snapshot().revision,
            action: WorkbenchAction::WorkspaceCreate {
                project_id: None,
                label: WorkbenchLabel::parse("New").unwrap(),
            },
        };
        let Some(WorkbenchResponse::Command(WorkbenchCommandResult {
            outcome: WorkbenchCommandOutcome::WorkspaceCreated { workspace_id, .. },
            ..
        })) =
            service.execute_workbench(WorkbenchRequest::Command(command).try_into().unwrap(), true)
        else {
            panic!("created");
        };
        workspace_id
    };
    let layout = |workspace_id| -> Option<WorkspaceLayout> {
        snapshot()
            .navigation
            .workspace(workspace_id)
            .unwrap()
            .layout
            .clone()
    };
    let file_bar_left = |layout: Option<WorkspaceLayout>| {
        matches!(
            layout.map(|layout| layout.root),
            Some(AreaNode::Split { children, .. })
                if matches!(children[0].node, AreaNode::FileBar { .. })
        )
    };

    let left = create("55555555555555555555555555555555");
    assert!(file_bar_left(layout(&left)));
    let Outcome::Edited { .. } =
        service.settings_outcome(&orchbee_workbench_protocol::SettingsOperation::Edit {
            changes: vec![orchbee_workbench_protocol::SettingChange::Set {
                key: orchbee_workbench_protocol::SettingPath::parse("appearance.file_bar.position")
                    .unwrap(),
                value: orchbee_workbench_protocol::SettingValue::Text("right".into()),
            }],
        })
    else {
        panic!("edited");
    };
    let right = create("66666666666666666666666666666666");
    assert_eq!(layout(&right), None);
    assert!(file_bar_left(layout(&left)));
}
