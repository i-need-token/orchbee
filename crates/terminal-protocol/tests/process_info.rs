use orchbee_terminal_protocol::{
    AttachmentId, AttachmentTarget, CURRENT_PROTOCOL_VERSION, CorrelationId, Envelope, HostEpoch,
    MessageRole, PayloadEncoding, ProcessInfoControl, ReadProcessInfo, TerminalId,
    TerminalLaunchKind, TerminalProcess, TerminalProcessConsole, TerminalProcessInfo,
    decode_process_info_control, decode_transport_envelope, encode_process_info_control,
    encode_transport_envelope, split_posix_command_line,
};

fn sample() -> TerminalProcessInfo {
    TerminalProcessInfo {
        attachment_id: AttachmentId::from_bytes([1; 16]).unwrap(),
        terminal_id: TerminalId::from_bytes([2; 16]).unwrap(),
        launch_kind: None,
        resume_evidence: Default::default(),
        root_pid: 41,
        processes: vec![
            TerminalProcess {
                pid: 41,
                parent_pid: Some(17),
                creation_time: 133_999_999_999_999_999,
                console: TerminalProcessConsole::Attached,
                image: Some(r"C:\Windows\System32\cmd.exe".into()),
                command_line: Some("cmd /C echo 中文 😀".into()),
                current_directory: None,
            },
            TerminalProcess {
                pid: 43,
                parent_pid: Some(41),
                creation_time: 133_999_999_999_999_998,
                console: TerminalProcessConsole::Unknown,
                image: None,
                command_line: None,
                current_directory: None,
            },
        ],
    }
}

#[test]
fn typescript_process_fixtures_refine_to_the_same_typed_rust_contract() {
    let fixture = |text| serde_json::from_str::<serde_json::Value>(text).unwrap();
    let control = fixture(include_str!(
        "../../../schemas/terminal/v1/fixtures/control-conformance.json"
    ));
    let evidence = fixture(include_str!(
        "../../../schemas/terminal/v1/fixtures/resume-evidence-conformance.json"
    ));
    for (fixture, pointer, role) in [
        (
            &control,
            "/commands/read_process_info",
            MessageRole::Request,
        ),
        (
            &control,
            "/commands/read_process_info_launch_kind",
            MessageRole::Request,
        ),
        (&control, "/outputs/process_info", MessageRole::Response),
        (
            &control,
            "/outputs/process_info_launch_kind",
            MessageRole::Response,
        ),
        (&evidence, "/request", MessageRole::Request),
        (&evidence, "/response", MessageRole::Response),
    ] {
        let payload = fixture.pointer(pointer).unwrap().as_str().unwrap();
        let decoded = decode_process_info_control(79, role, payload.as_bytes()).unwrap();
        let encoded = encode_process_info_control(&decoded).unwrap();
        assert_eq!(
            serde_json::from_slice::<serde_json::Value>(&encoded.payload).unwrap(),
            serde_json::from_str::<serde_json::Value>(payload).unwrap()
        );
    }
}

#[test]
fn correlated_process_request_and_owned_sample_round_trip_without_losing_filetime() {
    for value in [
        ProcessInfoControl::ReadProcessInfo(ReadProcessInfo {
            target: AttachmentTarget {
                attachment_id: sample().attachment_id,
            },
            include_launch_kind: false,
            include_resume_evidence: false,
        }),
        ProcessInfoControl::ReadProcessInfo(ReadProcessInfo {
            target: AttachmentTarget {
                attachment_id: sample().attachment_id,
            },
            include_launch_kind: true,
            include_resume_evidence: false,
        }),
        ProcessInfoControl::ProcessInfo(sample()),
        ProcessInfoControl::ProcessInfo(TerminalProcessInfo {
            launch_kind: Some(TerminalLaunchKind::ManagedPowershell),
            ..sample()
        }),
    ] {
        let encoded = encode_process_info_control(&value).unwrap();
        let mut envelope = Envelope {
            protocol: CURRENT_PROTOCOL_VERSION,
            role: encoded.role,
            kind: encoded.kind,
            optional_message: false,
            payload_encoding: PayloadEncoding::ControlJson,
            correlation_id: Some(CorrelationId::from_bytes([3; 16]).unwrap()),
            host_epoch: Some(HostEpoch::from_bytes([4; 16]).unwrap()),
            payload: &encoded.payload,
        };
        let record = encode_transport_envelope(&envelope).unwrap();
        let decoded = decode_transport_envelope(&record).unwrap();
        assert_eq!(decoded.kind, envelope.kind);
        assert_eq!(decoded.role, envelope.role);
        assert_eq!(decoded.correlation_id, envelope.correlation_id);
        assert_eq!(decoded.host_epoch, envelope.host_epoch);
        assert_eq!(
            decode_process_info_control(decoded.kind, decoded.role, decoded.payload).unwrap(),
            value
        );
        assert!(decode_process_info_control(79, MessageRole::Event, &encoded.payload).is_err());
        envelope.role = MessageRole::Event;
        assert!(encode_transport_envelope(&envelope).is_err());
    }
    let mut ended = sample();
    ended.processes.clear();
    assert!(encode_process_info_control(&ProcessInfoControl::ProcessInfo(ended)).is_ok());
}

#[test]
fn a_launch_kind_from_a_later_release_reads_as_another_program() {
    let encoded = encode_process_info_control(&ProcessInfoControl::ProcessInfo(sample())).unwrap();
    for (name, kind) in [
        ("managed-fish", TerminalLaunchKind::ManagedFish),
        ("other", TerminalLaunchKind::Other),
        ("managed-later-shell", TerminalLaunchKind::Other),
    ] {
        let mut reply: serde_json::Value = serde_json::from_slice(&encoded.payload).unwrap();
        reply["launchKind"] = name.into();
        let payload = serde_json::to_vec(&reply).unwrap();
        assert_eq!(
            decode_process_info_control(79, MessageRole::Response, &payload).unwrap(),
            ProcessInfoControl::ProcessInfo(TerminalProcessInfo {
                launch_kind: Some(kind),
                ..sample()
            }),
            "{name}"
        );
    }
}

#[test]
fn process_reply_rejects_short_or_long_rows_invalid_console_identity_and_noncanonical_rows() {
    let encoded = encode_process_info_control(&ProcessInfoControl::ProcessInfo(sample())).unwrap();
    let original: serde_json::Value = serde_json::from_slice(&encoded.payload).unwrap();
    let row = |edit: &dyn Fn(&mut Vec<serde_json::Value>)| {
        let mut bad = original.clone();
        edit(bad["processes"][0].as_array_mut().unwrap());
        decode_process_info_control(
            79,
            MessageRole::Response,
            &serde_json::to_vec(&bad).unwrap(),
        )
    };
    assert_eq!(original["processes"][0].as_array().unwrap().len(), 7);
    assert!(
        row(&|r| {
            r.pop();
        })
        .is_err(),
        "short row"
    );
    assert!(
        row(&|r| r.push(serde_json::Value::Null)).is_err(),
        "long row"
    );
    for (index, value) in [
        (0, serde_json::json!(0)),
        (0, serde_json::json!(4_294_967_296_u64)),
        (1, serde_json::json!(0)),
        (2, serde_json::json!("01")),
        (2, serde_json::json!("0")),
        (2, serde_json::json!("18446744073709551616")),
        (3, serde_json::json!("foreground")),
        (3, serde_json::Value::Null),
        (5, serde_json::json!("a\0b")),
    ] {
        assert!(row(&|r| r[index] = value.clone()).is_err(), "{index}");
    }
    for (field, value) in [
        ("attachmentId", serde_json::json!("0".repeat(32))),
        ("terminalId", serde_json::json!("F".repeat(32))),
        ("kind", serde_json::json!("foreground")),
        ("rootPid", serde_json::json!(0)),
    ] {
        let mut bad = original.clone();
        bad[field] = value;
        assert!(
            decode_process_info_control(
                79,
                MessageRole::Response,
                &serde_json::to_vec(&bad).unwrap()
            )
            .is_err()
        );
    }
    let duplicate = String::from_utf8(encoded.payload).unwrap().replacen(
        "\"rootPid\":41",
        "\"rootPid\":41,\"rootPid\":42",
        1,
    );
    assert!(decode_process_info_control(79, MessageRole::Response, duplicate.as_bytes()).is_err());
}

#[test]
fn row_membership_and_text_bounds_are_enforced_on_both_sides() {
    for count in [0, 1, 256, 257] {
        let mut value = sample();
        value.processes = (0..count)
            .map(|index| {
                let mut row = sample().processes.remove(0);
                row.pid = index + 1;
                row
            })
            .collect();
        assert_eq!(
            encode_process_info_control(&ProcessInfoControl::ProcessInfo(value)).is_ok(),
            count <= 256
        );
    }
    let mut duplicate = sample();
    duplicate.processes.push(duplicate.processes[0].clone());
    assert!(encode_process_info_control(&ProcessInfoControl::ProcessInfo(duplicate)).is_err());
    for (text, accepted) in [("😀".repeat(2048), true), ("😀".repeat(2048) + "x", false)] {
        let mut value = sample();
        value.processes[0].command_line = Some(text);
        assert_eq!(
            encode_process_info_control(&ProcessInfoControl::ProcessInfo(value)).is_ok(),
            accepted
        );
    }
    let mut too_large = sample();
    too_large.processes = (1..=256)
        .map(|pid| TerminalProcess {
            pid,
            command_line: Some("\n".repeat(4096)),
            ..sample().processes.remove(0)
        })
        .collect();
    assert!(encode_process_info_control(&ProcessInfoControl::ProcessInfo(too_large)).is_err());
}

/// The POSIX Host's quoting (`process_query_posix.zig`), which is Python's `shlex.quote`.
fn host_quoted(arguments: &[&str]) -> String {
    arguments
        .iter()
        .map(|argument| {
            let safe = !argument.is_empty()
                && argument
                    .chars()
                    .all(|c| c.is_ascii_alphanumeric() || "_@%+=:,./-".contains(c));
            if safe {
                (*argument).to_owned()
            } else {
                format!("'{}'", argument.replace('\'', "'\"'\"'"))
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

#[test]
fn a_posix_command_line_splits_back_into_the_arguments_the_host_quoted() {
    for arguments in [
        &["/bin/zsh"][..],
        &["/bin/zsh", "-l"],
        &["-zsh"],
        &["node", "/opt/homebrew/bin/gemini", "--model", "gemini 2.5"],
        &["claude", ""],
        &["claude", "", "-p"],
        &["sh", "-c", r#"it's "quoted" $HOME `date` \ ; | & > *"#],
        &[
            "python3",
            "/Users/u/Library/Application Support/x.py",
            "中文 😀",
        ],
        &["printf", "line one\nline two\ttab"],
        &["'", "''", "\"", "a'b'c"],
        &["--flag=a b", "@x", "%y", "+z", "a,b", "k:v"],
    ] {
        assert_eq!(
            split_posix_command_line(&host_quoted(arguments)).as_deref(),
            Some(
                &arguments
                    .iter()
                    .map(|a| (*a).to_owned())
                    .collect::<Vec<_>>()[..]
            ),
            "{arguments:?}"
        );
    }
}

#[test]
fn text_the_host_quoting_cannot_produce_is_unreadable() {
    for line in [
        "",
        " ",
        " zsh",
        "zsh ",
        "zsh  -l",
        "zsh\t-l",
        "'unclosed",
        "\"unclosed",
        "\"$HOME\"",
        r#""a\b""#,
        "\"`date`\"",
        r"a\ b",
        "$HOME",
        "a;b",
        "a|b",
        "~/x",
        "*",
        "中文",
    ] {
        assert_eq!(split_posix_command_line(line), None, "{line:?}");
    }
    // Plain double quotes are literal in a POSIX shell, so they split as one would.
    assert_eq!(
        split_posix_command_line("say \"hello world\"x"),
        Some(vec!["say".to_owned(), "hello worldx".to_owned()])
    );
}

/// The arguments a client reads from one process on the machine whose image path this is.
fn arguments(image: &str, line: &str) -> Option<Vec<String>> {
    TerminalProcess {
        image: Some(image.into()),
        command_line: Some(line.into()),
        ..sample().processes[0].clone()
    }
    .arguments()
}

#[test]
fn a_process_is_read_in_the_form_of_its_own_system() {
    let windows = r"C:\Program Files\nodejs\node.exe";
    for (line, expected) in [
        // The documented examples of the Windows rules, behind a program that needs its quotes.
        (
            r#""C:\a b\p.exe" "abc" d e"#,
            &[r"C:\a b\p.exe", "abc", "d", "e"][..],
        ),
        (r#"p a\\b d"e f"g h"#, &["p", r"a\\b", "de fg", "h"]),
        (r#"p a\\\"b c d"#, &["p", r#"a\"b"#, "c", "d"]),
        (r#"p a\\\\"b c" d e"#, &["p", r"a\\b c", "d", "e"]),
        // A path keeps the backslashes a POSIX shell would take for escapes.
        (
            r"node C:\npm\codex.js --yolo",
            &["node", r"C:\npm\codex.js", "--yolo"],
        ),
    ] {
        assert_eq!(arguments(windows, line).unwrap(), expected, "{line}");
    }
    let quoted = "claude --append-system-prompt 'say \"hi\" -p'";
    assert_eq!(
        arguments("/opt/claude", quoted).unwrap(),
        ["claude", "--append-system-prompt", "say \"hi\" -p"]
    );
    assert_eq!(arguments("/opt/node", r"node C:\npm\codex.js"), None);
    for line in [" ", "codex\0.exe", &"a".repeat(4097)] {
        assert_eq!(arguments(windows, line), None);
    }
}

/// Every short line over the characters the rules treat specially reads as the system reads it.
#[cfg(windows)]
#[test]
fn a_windows_command_line_splits_as_the_system_splits_it() {
    let mut lines = vec![String::new()];
    for _ in 0..6 {
        lines = lines
            .iter()
            .flat_map(|line| ['a', ' ', '\t', '\n', '"', '\\'].map(|c| format!("{line}{c}")))
            .chain(std::iter::once(String::new()))
            .collect();
    }
    for tail in &lines {
        for line in [tail.clone(), format!("p {tail}")] {
            if !line.trim().is_empty() {
                assert_eq!(
                    arguments("p.exe", &line),
                    winsafe::CommandLineToArgv(&line).ok(),
                    "{line:?}"
                );
            }
        }
    }
}
