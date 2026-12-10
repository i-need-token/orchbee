use super::*;
#[cfg(windows)]
mod windows;

// Only a Windows release installation produces this report, and its schema names that platform.
#[cfg(windows)]
#[test]
fn installed_channel_is_bound_to_release_observation_without_widening_v1() {
    let schema: Value =
        serde_json::from_str(include_str!("../../schemas/orchbee.status.client.json")).unwrap();
    let validator = jsonschema::validator_for(&schema).unwrap();
    let report = Report::Client {
        executable: PathBuf::from("C:/release/orchbee.exe"),
        cohort: Cohort::Available("a".repeat(64)),
        installation: crate::cli::installation::Installation::Verified {
            channel: orchbee_local_runtime::UpdateChannel::Preview,
            version: "0.1.0".into(),
            build_id: "test".into(),
            manifest: "b".repeat(64),
        },
    };
    let doc = report.document();
    validator.validate(&doc).unwrap();
    assert_eq!(doc["version"], 1);
    assert_eq!(doc["result"]["delivery"], "native-release");
    assert_eq!(doc["result"]["updateChannel"], "preview");
    let mut bad = doc.clone();
    bad["result"]["updateChannel"] = json!("stable");
    assert!(!validator.is_valid(&bad));
}

/// Every reported process keeps its role and version in the schema-bound document, and an unknown
/// role or state stays readable.
#[test]
fn reported_processes_keep_their_order_versions_and_unknown_values() {
    use orchbee_connection_handshake::{
        Build, Extensions, ProcessEntry, ProcessRole, ProcessState, ProductVersion, QueryResult,
    };
    let entry = |role, version: &str, pid, state| ProcessEntry {
        role,
        product_version: ProductVersion::new(version).unwrap(),
        build: Build::default(),
        environment: orchbee_local_runtime::environment_name(),
        pid: std::num::NonZeroU32::new(pid).unwrap(),
        state,
        terminals: 0,
        connections: Vec::new(),
    };
    let result = QueryResult::new(
        vec![
            entry(ProcessRole::Server, "2.0.0", 7, ProcessState::Ready),
            entry(ProcessRole::Worker, "2.0.0", 8, ProcessState::Draining),
            entry(ProcessRole::TerminalHost, "2.1.0", 10, ProcessState::Ready),
            entry(ProcessRole::Unknown, "3.0.0", 9, ProcessState::Unknown),
        ],
        Some(false),
        Extensions::new(),
    )
    .unwrap();
    let report = || {
        Report::Server(ServerReport {
            scope: format!("orchbee-native-{}", "1".repeat(32)),
            runtime: PathBuf::from(r"C:\runtime"),
            endpoint: Some(PathBuf::from(r"\\.\pipe\test")),
            server: Server::Observed(result.clone(), None),
        })
    };
    let doc = report().document();
    let schema: Value =
        serde_json::from_str(include_str!("../../schemas/orchbee.status.server.json")).unwrap();
    let validator = jsonschema::draft202012::new(&schema).unwrap();
    validator.validate(&doc).unwrap();
    let roles = doc["result"]["server"]["processes"]
        .as_array()
        .unwrap()
        .iter()
        .map(|process| (process["role"].clone(), process["version"].clone()))
        .collect::<Vec<_>>();
    assert_eq!(
        roles,
        [
            (json!("server"), json!("2.0.0")),
            (json!("worker"), json!("2.0.0")),
            (json!("terminal-host"), json!("2.1.0")),
            (json!("unknown"), json!("3.0.0")),
        ]
    );
    assert_eq!(doc["result"]["server"]["processes"][3]["state"], "unknown");
    let mut empty = doc.clone();
    empty["result"]["server"]["processes"] = json!([]);
    assert!(!validator.is_valid(&empty));
    // Text lists one line per process in both locales, each labelled by its role.
    for (locale, host) in [
        (Locale::EnUs, "Terminal Host process"),
        (Locale::ZhCn, "Terminal Host 进程"),
    ] {
        let text = String::from_utf8(emit(report(), OutputFormat::Text, locale).stdout).unwrap();
        assert_eq!(text.matches("2.0.0").count(), 2, "{text}");
        assert_eq!(text.matches("3.0.0").count(), 1, "{text}");
        let host_line = text.lines().find(|line| line.contains("2.1.0")).unwrap();
        assert!(
            host_line.contains(host) && host_line.contains("10"),
            "{text}"
        );
    }
}

#[test]
fn cancellation_and_timeout_use_their_own_localized_stage_without_activation_copy() {
    let schema: Value =
        serde_json::from_str(include_str!("../../schemas/orchbee.cli.failure.json")).unwrap();
    let validator = jsonschema::draft202012::new(&schema).unwrap();
    for (kind, status) in [(FailureKind::Cancelled, 130), (FailureKind::Timeout, 7)] {
        let en = failed(Failure::new(kind), OutputFormat::Json, Locale::EnUs);
        let zh = failed(Failure::new(kind), OutputFormat::Json, Locale::ZhCn);
        assert_eq!(en.stdout, zh.stdout);
        assert_ne!(en.stderr, zh.stderr);
        assert_eq!(en.status, status);
        assert!(!en.stderr.contains("start"));
        let doc: Value = serde_json::from_slice(&en.stdout).unwrap();
        validator.validate(&doc).unwrap();
        assert_eq!(doc["failure"]["details"], json!({"stage":"runtime-status"}));
        assert!(
            failed(Failure::new(kind), OutputFormat::Text, Locale::EnUs)
                .stdout
                .is_empty()
        );
    }
}

/// A Session whose moves a failed move stopped reports the stop with the terminals that Hosts
/// older than its Worker still run, in a document its schema admits with the `restart` member the
/// update command reads; a stop outside the token grammar reads as none.
#[test]
fn stopped_moves_name_their_step_and_the_terminals_left_behind() {
    use crate::cli::update::restart_tier::{HostRestart, Restart, Tier};
    use orchbee_connection_handshake::{
        Build, CapabilityName, Extensions, ProcessEntry, ProcessRole, ProcessState, ProductVersion,
        QueryResult,
    };
    let entry = |role, version: &str, pid, terminals| ProcessEntry {
        role,
        product_version: ProductVersion::new(version).unwrap(),
        build: Build::default(),
        environment: orchbee_local_runtime::environment_name(),
        pid: std::num::NonZeroU32::new(pid).unwrap(),
        state: ProcessState::Ready,
        terminals,
        connections: Vec::new(),
    };
    let query = |stopped: Value| {
        let mut extensions = Extensions::new();
        extensions
            .insert(CapabilityName::new("moves-stopped").unwrap(), stopped)
            .unwrap();
        QueryResult::new(
            vec![
                entry(ProcessRole::Server, "2.0.0", 7, 0),
                entry(ProcessRole::Worker, "2.0.0", 8, 0),
                entry(ProcessRole::TerminalHost, "1.9.0", 10, 24),
                entry(ProcessRole::TerminalHost, "1.8.0", 11, 0),
                entry(ProcessRole::TerminalHost, "2.0.0", 12, 3),
            ],
            Some(true),
            extensions,
        )
        .unwrap()
    };
    let restart = Restart {
        tier: Tier::Recommended,
        hosts: vec![HostRestart {
            pid: std::num::NonZeroU32::new(10).unwrap(),
            tier: Tier::Recommended,
            terminals: 24,
            moves: true,
        }],
    }
    .json();
    let report = |result: QueryResult| {
        Report::Server(ServerReport {
            scope: format!("orchbee-native-{}", "1".repeat(32)),
            runtime: PathBuf::from(r"C:\runtime"),
            endpoint: Some(PathBuf::from(r"\.\pipe\test")),
            server: Server::Observed(result, Some(restart.clone())),
        })
    };
    let schema: Value =
        serde_json::from_str(include_str!("../../schemas/orchbee.status.server.json")).unwrap();
    let validator = jsonschema::draft202012::new(&schema).unwrap();
    let stopped = json!({"step": "restore", "reason": "missing-resource"});
    let doc = report(query(stopped.clone())).document();
    validator.validate(&doc).unwrap();
    assert_eq!(
        doc["result"]["server"]["moves"],
        json!({"terminals": 24, "version": "1.9.0", "stopped": stopped})
    );
    for (locale, label) in [
        (Locale::EnUs, "Terminal moves stopped"),
        (Locale::ZhCn, "终端转移已停止"),
    ] {
        let text = String::from_utf8(
            emit(report(query(stopped.clone())), OutputFormat::Text, locale).stdout,
        )
        .unwrap();
        let line = text.lines().find(|line| line.starts_with(label)).unwrap();
        assert!(
            line.contains("restore") && line.contains("missing-resource") && line.contains("24"),
            "{text}"
        );
    }
    let unread = report(query(json!({"step": "Restore", "reason": "other"}))).document();
    validator.validate(&unread).unwrap();
    assert_eq!(
        unread["result"]["server"]["moves"],
        json!({"terminals": 24, "version": "1.9.0"})
    );
    let text = String::from_utf8(
        emit(
            report(query(json!({"step": "Restore", "reason": "other"}))),
            OutputFormat::Text,
            Locale::EnUs,
        )
        .stdout,
    )
    .unwrap();
    assert!(!text.contains("Terminal moves stopped"), "{text}");
}

/// Moves that still run name what their last turn waited for, in a document its schema admits and
/// as one text line in each locale; a reason outside the token grammar, or one beside moves that
/// ended, reads as none.
#[test]
fn running_moves_name_what_they_wait_for() {
    use orchbee_connection_handshake::{
        Build, CapabilityName, Extensions, ProcessEntry, ProcessRole, ProcessState, ProductVersion,
        QueryResult,
    };
    let entry = |role, version: &str, pid, terminals| ProcessEntry {
        role,
        product_version: ProductVersion::new(version).unwrap(),
        build: Build::default(),
        environment: orchbee_local_runtime::environment_name(),
        pid: std::num::NonZeroU32::new(pid).unwrap(),
        state: ProcessState::Ready,
        terminals,
        connections: Vec::new(),
    };
    let report = |left: Value| {
        let mut extensions = Extensions::new();
        extensions
            .insert(CapabilityName::new("moves-left").unwrap(), left)
            .unwrap();
        let result = QueryResult::new(
            vec![
                entry(ProcessRole::Server, "2.0.0", 7, 0),
                entry(ProcessRole::Worker, "2.0.0", 8, 0),
                entry(ProcessRole::TerminalHost, "1.9.0", 10, 2),
            ],
            Some(true),
            extensions,
        )
        .unwrap();
        Report::Server(ServerReport {
            scope: format!("orchbee-native-{}", "1".repeat(32)),
            runtime: PathBuf::from(r"C:\runtime"),
            endpoint: Some(PathBuf::from(r"\\.\pipe\test")),
            server: Server::Observed(result, None),
        })
    };
    let schema: Value =
        serde_json::from_str(include_str!("../../schemas/orchbee.status.server.json")).unwrap();
    let validator = jsonschema::draft202012::new(&schema).unwrap();
    let waiting = json!({"state": "running", "terminals": [], "waiting": "keeper-update"});
    let doc = report(waiting.clone()).document();
    validator.validate(&doc).unwrap();
    assert_eq!(doc["result"]["server"]["moves"]["waiting"], "keeper-update");
    for (locale, label) in [
        (Locale::EnUs, "Terminal moves wait for"),
        (Locale::ZhCn, "终端转移正在等待"),
    ] {
        let text =
            String::from_utf8(emit(report(waiting.clone()), OutputFormat::Text, locale).stdout)
                .unwrap();
        let line = text.lines().find(|line| line.starts_with(label)).unwrap();
        assert!(line.contains("keeper-update"), "{text}");
    }
    for unread in [
        json!({"state": "running", "terminals": [], "waiting": "Keeper"}),
        json!({"state": "settled", "terminals": [], "waiting": "keeper-update"}),
    ] {
        let doc = report(unread).document();
        validator.validate(&doc).unwrap();
        assert!(doc["result"]["server"]["moves"].get("waiting").is_none());
    }
}

/// The Server's `machine-updates` query extension reaches `status server` as `machineUpdates`, in a
/// document its schema admits and as one text line in each locale; a member outside the
/// extension's grammar reads as none, so a newer Server's shape never breaks the report.
#[test]
fn machine_updates_mirror_the_query_extension_and_an_unreadable_one_reads_as_none() {
    use orchbee_connection_handshake::{
        Build, CapabilityName, Extensions, ProcessEntry, ProcessRole, ProcessState, ProductVersion,
        QueryResult,
    };
    let query = |updates: Value| {
        let mut extensions = Extensions::new();
        extensions
            .insert(CapabilityName::new("machine-updates").unwrap(), updates)
            .unwrap();
        QueryResult::new(
            vec![ProcessEntry {
                role: ProcessRole::Server,
                product_version: ProductVersion::new("2.0.0").unwrap(),
                build: Build::default(),
                environment: orchbee_local_runtime::environment_name(),
                pid: std::num::NonZeroU32::new(7).unwrap(),
                state: ProcessState::Ready,
                terminals: 0,
                connections: Vec::new(),
            }],
            Some(true),
            extensions,
        )
        .unwrap()
    };
    let report = |result: QueryResult| {
        Report::Server(ServerReport {
            scope: format!("orchbee-native-{}", "1".repeat(32)),
            runtime: PathBuf::from(r"C:\runtime"),
            endpoint: Some(PathBuf::from(r"\.\pipe\test")),
            server: Server::Observed(result, None),
        })
    };
    let schema: Value =
        serde_json::from_str(include_str!("../../schemas/orchbee.status.server.json")).unwrap();
    let validator = jsonschema::draft202012::new(&schema).unwrap();
    let updates = json!({"version": "2.1.0", "pending": 1, "machines": [
        {"machine": "a".repeat(32), "state": "installing"},
        {"machine": "b".repeat(32), "state": "installed"},
    ]});
    let doc = report(query(updates.clone())).document();
    validator.validate(&doc).unwrap();
    assert_eq!(doc["result"]["server"]["machineUpdates"], updates);
    for (locale, label, line) in [
        (
            Locale::EnUs,
            "Machine updates",
            "1 of 2 machines still installing 2.1.0",
        ),
        (Locale::ZhCn, "机器更新", "2 台机器中仍有 1 台在安装 2.1.0"),
    ] {
        let text = String::from_utf8(
            emit(report(query(updates.clone())), OutputFormat::Text, locale).stdout,
        )
        .unwrap();
        let found = text.lines().find(|found| found.starts_with(label)).unwrap();
        assert!(found.ends_with(line), "{text}");
    }
    for unreadable in [
        json!({"version": "2.1.0", "pending": 1, "machines": [{"machine": "a", "state": "queued"}]}),
        json!({"version": "2.1.0", "pending": 1, "machines": [{"machine": "a".repeat(32), "state": "paused"}]}),
        json!({"version": "2.1.0", "pending": -1, "machines": []}),
        json!({"version": "2.1.0", "pending": 0, "machines": [], "extra": true}),
    ] {
        let doc = report(query(unreadable)).document();
        validator.validate(&doc).unwrap();
        assert!(doc["result"]["server"].get("machineUpdates").is_none());
    }
}
