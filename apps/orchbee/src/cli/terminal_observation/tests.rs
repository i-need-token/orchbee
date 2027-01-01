use super::*;
use crate::cli::results::{PanelProcessInfoDoc, TerminalRow};
use crate::cli_text::CliText;
use orchbee_terminal_protocol::{
    TerminalId, TerminalProcess, TerminalProcessConsole, TerminalProcessInfo,
    decode_terminal_text_frame,
};

/// One observed terminal whose root process `cmd.exe` reports `C:\root`.
pub(in crate::cli) fn observed() -> Read {
    let frame = decode_terminal_text_frame(include_bytes!(
        "../../../../../schemas/terminal/v1/fixtures/terminal-frame.bin"
    ))
    .unwrap();
    let info = TerminalProcessInfo {
        attachment_id: frame.route.attachment_id,
        terminal_id: TerminalId::from_bytes([1; 16]).unwrap(),
        root_pid: 10,
        processes: vec![TerminalProcess {
            pid: 10,
            parent_pid: None,
            creation_time: 1,
            console: TerminalProcessConsole::Attached,
            image: Some("C:\\Windows\\cmd.exe".into()),
            command_line: Some("cmd.exe".into()),
            current_directory: Some("C:\\root".into()),
        }],
        launch_kind: None,
        resume_evidence: Default::default(),
    };
    let terminal = TerminalRow {
        terminal_id: "1".repeat(32),
        worker_id: "2".repeat(32),
        presentation_id: "3".repeat(32),
        panel_id: "4".repeat(32),
        tab_id: "5".repeat(32),
        terminal_context_id: "6".repeat(32),
    };
    Read {
        here: true,
        frame: Metadata {
            route: frame.route,
            columns: frame.geometry.columns,
            rows: frame.geometry.rows,
            alternate_screen: false,
            scrollback_rows: frame.scrollback_rows,
            title: frame.title,
            current_directory: Some("file:///C:/frame%20%E9%A1%B9%E7%9B%AE".into()),
        },
        processes: Some((
            json!({}),
            PanelProcessInfoDoc {
                terminal,
                info,
                server: crate::cli::processes::ServerIdentity {
                    identity: orchbee_agent_observation_protocol::AgentProcessIdentity::None,
                    anchor: None,
                },
            },
        )),
    }
}

// Frame directories decode by this machine's rules (`reported_directory`); these fixtures are
// Windows paths.
#[cfg(windows)]
#[test]
fn metadata_directory_precedes_root_without_hiding_separate_process_directory() {
    let mut read = observed();
    let result = Observation::Observed(Box::new(read)).fields();
    assert_eq!(result["cwd"], "C:\\frame 项目");
    assert_eq!(result["cwdSource"], "terminal-frame");
    assert_eq!(result["foregroundCwd"], "C:\\root");
    assert_eq!(result["terminalTitle"], "Orchbee 🐝");
    read = observed();
    read.frame.current_directory = None;
    let result = Observation::Observed(Box::new(read)).fields();
    assert_eq!(result["cwd"], "C:\\root");
    assert_eq!(result["cwdSource"], "root-process");
    read = observed();
    read.processes = None;
    let result = Observation::Observed(Box::new(read)).fields();
    assert_eq!(result["cwd"], "C:\\frame 项目");
    assert_eq!(result["foregroundCwd"], Value::Null);
    assert_eq!(
        result["terminalObservation"]["processes"]["state"],
        "unavailable"
    );
    for unavailable in [Observation::Unbound, Observation::Unavailable] {
        let fields = unavailable.fields();
        assert!(fields["cwd"].is_null());
        assert!(fields["terminalTitle"].is_null());
    }
}

#[cfg(windows)]
#[test]
fn osc_directory_decodes_once_without_admitting_uri_syntax_as_a_windows_path() {
    for (raw, expected) in [
        ("file:///C:/one%20two", "C:\\one two"),
        ("file://localhost/C:/a+b", "C:\\a+b"),
        ("file://server/share/dir", "\\\\server\\share\\dir"),
        ("file:///C:/a%2520b", "C:\\a%20b"),
        ("C:\\项目", "C:\\项目"),
    ] {
        assert_eq!(
            reported_directory(raw, true, None).as_deref(),
            Some(expected)
        );
    }
    for raw in [
        "",
        "relative",
        "C:relative",
        "file:///tmp/work",
        "file:///C:/bad%",
        "file:///C:/%ff",
        "file:///C:/%00",
        "file:///C:/a?x",
        "file:///C:/a#b",
        "file://user@host/share",
        "file://server/share/%0a",
        "\\\\.\\pipe\\not-a-directory",
    ] {
        assert!(reported_directory(raw, true, None).is_none(), "{raw}");
    }
}

#[test]
fn a_terminal_elsewhere_reports_by_the_rules_its_own_processes_show() {
    let null = Value::Null;
    for (report, process, cwd, source) in [
        (
            "file:///Users/bee/a%20b",
            Some("/Users/bee"),
            json!("/Users/bee/a b"),
            json!("terminal-frame"),
        ),
        (
            "file:///C:/a%20b",
            Some("C:\\bee"),
            json!("C:\\a b"),
            json!("terminal-frame"),
        ),
        // The name another machine goes by is not known here.
        (
            "file://studio/Users/bee/work",
            Some("/Users/bee"),
            json!("/Users/bee"),
            json!("root-process"),
        ),
        ("file:///Users/bee", None, null.clone(), null),
    ] {
        let mut read = observed();
        read.here = false;
        read.frame.current_directory = Some(report.into());
        read.processes.as_mut().unwrap().1.info.processes[0].current_directory =
            process.map(str::to_owned);
        let fields = Observation::Observed(Box::new(read)).fields();
        assert_eq!(fields["cwd"], cwd, "{report}");
        assert_eq!(fields["cwdSource"], source, "{report}");
    }
}

#[test]
fn runtime_text_escapes_untrusted_metadata_in_both_locales() {
    let mut read = observed();
    let title = "C:\\title \"quoted\" 🐝\x1b]0;evil\x07\r\n\u{202e}next";
    let current_directory = "C:\\dir \"quoted\" 项目";
    read.frame.title = Some(title.into());
    // The root process directory reaches `cwd` verbatim on every platform.
    read.frame.current_directory = None;
    read.processes.as_mut().unwrap().1.info.processes[0].current_directory =
        Some(current_directory.into());
    let mut fields = Observation::Observed(Box::new(read)).fields();
    let agent_title = "C:\\agent \"title\" 🐝\x1b\u{202e}";
    let display_agent = "C:\\Workers\\bee \"display\"";
    let token_value = "C:\\token \"value\" 🐝\x1b";
    let state_label = "Ready\u{202e}";
    fields["metadata"] = json!({
        "presentation": {
            "title": agent_title,
            "displayAgent": display_agent,
            "stateLabels": {"ready": state_label}
        },
        "tokens": {"C:\\token \"key\" 🐝": token_value}
    });
    assert_eq!(fields["terminalTitleStripped"], title);
    assert_eq!(fields["cwd"], current_directory);
    assert_eq!(fields["metadata"]["presentation"]["title"], agent_title);
    assert_eq!(
        fields["metadata"]["presentation"]["displayAgent"],
        display_agent
    );
    assert_eq!(
        fields["metadata"]["tokens"]["C:\\token \"key\" 🐝"],
        token_value
    );
    assert_eq!(
        fields["metadata"]["presentation"]["stateLabels"]["ready"],
        state_label
    );

    let rendered_title = r#"C:\title "quoted" 🐝\u{001b}]0;evil\u{0007}\r\n\u{202e}next"#;
    let rendered_agent_title = r#"C:\agent "title" 🐝\u{001b}\u{202e}"#;
    let rendered_display_agent = r#"C:\Workers\bee "display""#;
    let rendered_token_key = r#"C:\token "key" 🐝"#;
    let rendered_token_value = r#"C:\token "value" 🐝\u{001b}"#;
    let rendered_state_label = r#"Ready\u{202e}"#;
    for locale in [
        crate::localization::Locale::EnUs,
        crate::localization::Locale::ZhCn,
    ] {
        let bytes = crate::cli::output::render_text(|out| render(out, &fields, locale)).unwrap();
        let text = String::from_utf8(bytes).unwrap();
        let expected = format!(
            "{}\n{rendered_title}  {current_directory}\n{}\n{rendered_agent_title}  {rendered_display_agent}\n{rendered_token_key}={rendered_token_value}\nready={rendered_state_label}\n",
            CliText::new(locale).cli_agent_terminal_heading(),
            CliText::new(locale).cli_panel_metadata_heading()
        );
        assert_eq!(text, expected);
        assert!(!text.contains('\x1b'));
        assert!(!text.contains('\x07'));
        assert!(!text.contains('\r'));
        assert!(!text.contains('\u{202e}'));
    }
}
