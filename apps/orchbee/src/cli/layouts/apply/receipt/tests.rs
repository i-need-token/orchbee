use super::*;
use crate::cli_text::CliText;
use crate::invocation::{SendSourceCause, UsageReason};

fn tab(new: Option<&str>) -> Change {
    Change::Tab {
        old: None,
        new: new.map(|id| WorkbenchTabId::parse(id).unwrap()),
    }
}

#[test]
fn text_failure_retains_localized_source_diagnostic_and_escapes_untrusted_paths() {
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let mut failure = Failure::new(FailureKind::InvalidUsage);
        failure.usage = Some(Box::new(UsageReason::SendSource {
            option: "--file",
            value: Some("C:\\bad\u{1b}[31m\tfile".into()),
            cause: SendSourceCause::NotRegularFile,
        }));
        let diagnostic = CliText::new(locale).cli_failure(&failure);
        let result = Receipt::new(tab(None)).emit(Some(failure), OutputFormat::Text, locale);
        assert_eq!(result.status, 2);
        assert!(result.stdout.is_empty());
        assert!(result.stderr.contains(&diagnostic));
        assert!(!result.stderr.contains('\u{1b}'));
    }
}

#[test]
fn repeated_close_observations_retain_latest_status_without_unbounded_output() {
    let mut receipt = Receipt::new(tab(None));
    receipt.record("replace", json!({"request":"retained"}));
    for _ in 0..10000 {
        receipt.record("replace-status", json!({"status":{"kind":"closing"}}));
    }
    receipt.record(
        "replace-status",
        json!({"status":{"kind":"closed","revision":"8"}}),
    );
    assert_eq!(receipt.effects.len(), 2);
    assert_eq!(receipt.effects[0]["document"]["request"], "retained");
    assert_eq!(receipt.effects[1]["document"]["status"]["kind"], "closed");
}

#[test]
fn large_valid_member_layout_keeps_all_recovery_identities_within_the_native_output_budget() {
    fn id(n: usize) -> String {
        format!("{n:032x}")
    }
    fn root(count: usize, next: &mut usize) -> Value {
        if count > 1 {
            return json!({"type":"split","direction":"right","ratio":0.5,
            "first":root(count/2,next),"second":root(count-count/2,next)});
        }
        *next += 1;
        let panel = id(*next);
        let mut members = Vec::new();
        for _ in 0..17 {
            *next += 1;
            members.push(
                json!({"presentationId":id(*next),"name":"n".repeat(512),"label":"l".repeat(512),
            "start":true,"command":null,"cwd":format!("C:\\{}","x".repeat(697)),"env":{}}),
            );
        }
        let primary = members.remove(0);
        json!({"type":"panel","panelId":panel,"primary":primary,"children":members})
    }
    let layout = json!({"workspaceId":id(5),"terminalContextId":id(2),"tabId":id(3),"maximized":false,"focusedPanelId":id(101),"root":root(24,&mut 100)});
    let export = json!({"schema":"orchbee.layout.export","version":1,"source":{"kind":"layout-observation","scope":"client","sessionId":id(1),"revision":"500","clientId":id(4),"viewRevision":"2"},"result":{"layout":layout}});
    assert!(output::encode_document(&export).unwrap().len() <= 1024 * 1024);
    let mut receipt = Receipt::new(tab(Some(&id(3))));
    receipt.stage = "complete";
    receipt.layout = Some(layout);
    for n in 0..408 {
        receipt.record("launch",json!({"action":"panel.create-terminal","sessionId":id(1),"requestId":id(n+1000),"baseRevision":n.to_string(),
            "result":{"kind":"panel-terminal-pending","revision":(n+1).to_string(),"terminalContextId":id(2),"tabId":id(3),"panelId":id(101),"presentationId":id(102)}}));
    }
    let output = receipt.emit(None, OutputFormat::Json, Locale::EnUs);
    assert_eq!(output.status, 0);
    assert!(output.stdout.len() > 1024 * 1024);
    assert!(output.stdout.len() <= crate::cli::output::LIMIT);
    let doc: Value = serde_json::from_slice(&output.stdout).unwrap();
    assert_eq!(doc["result"]["effects"].as_array().unwrap().len(), 408);
    let schema: Value =
        serde_json::from_str(include_str!("../../../schemas/orchbee.layout.apply.json")).unwrap();
    jsonschema::validator_for(&schema)
        .unwrap()
        .validate(&doc)
        .unwrap();
}

#[test]
fn both_text_locales_retain_exact_layout_request_id_on_unknown_launch() {
    let mut receipt = Receipt::new(tab(None));
    receipt.stage = "launch";
    let request = "00000000000000000000000000001234";
    receipt.record(
        "launch",
        json!({"requestId":request,"result":{"kind":"outcome-unknown","reason":"response-read"}}),
    );
    for locale in [Locale::EnUs, Locale::ZhCn] {
        let result = receipt.emit(
            Some(super::super::error(
                FailureKind::OutcomeUnknown,
                "launch-unavailable",
            )),
            OutputFormat::Text,
            locale,
        );
        assert_eq!(result.status, 8);
        assert!(result.stdout.is_empty());
        assert!(result.stderr.contains(request));
    }
}

#[test]
fn a_completed_receipt_with_file_and_page_panels_matches_its_schema() {
    let id = |n: u32| format!("{n:032x}");
    let file = json!({"type":"panel","panelId":id(7),"content":{"kind":"file","path":"C:\\src\\main.rs","machine":"local","label":"main.rs"}});
    let page = json!({"type":"panel","panelId":id(8),"content":{"kind":"web","url":"https://example.com/","machine":"local"}});
    let mut receipt = Receipt::new(tab(Some(&id(3))));
    receipt.stage = "complete";
    receipt.layout = Some(
        json!({"workspaceId":id(5),"terminalContextId":id(2),"tabId":id(3),"maximized":null,"focusedPanelId":null,
        "root":{"type":"split","direction":"right","ratio":0.5,"first":file,"second":page}}),
    );
    receipt.record(
        "create",
        json!({"action":"tab.create-layout","sessionId":id(1),"requestId":id(9),"baseRevision":"4",
        "result":{"kind":"rejected","revision":"4","reason":"url-invalid"}}),
    );
    let output = receipt.emit(None, OutputFormat::Json, Locale::EnUs);
    let schema: Value =
        serde_json::from_str(include_str!("../../../schemas/orchbee.layout.apply.json")).unwrap();
    jsonschema::validator_for(&schema)
        .unwrap()
        .validate(&serde_json::from_slice(&output.stdout).unwrap())
        .unwrap();
}

/// A Workspace's receipt names the Workspace and its new Tabs in place of one Tab, whether the
/// replacement went through or was refused before anything changed.
#[test]
fn a_workspace_receipt_matches_its_schema_and_names_what_it_replaced() {
    let id = |n: u32| format!("{n:032x}");
    let schema: Value =
        serde_json::from_str(include_str!("../../../schemas/orchbee.layout.apply.json")).unwrap();
    let schema = jsonschema::validator_for(&schema).unwrap();
    let action = json!({"action":"workspace.replace-layout","sessionId":id(1),"requestId":id(9),"baseRevision":"4"});
    let with = |result: Value| {
        let mut effect = action.clone();
        effect["result"] = result;
        effect
    };
    let receipt = |tabs: Vec<WorkbenchTabId>| {
        Receipt::new(Change::Workspace {
            id: Some(WorkbenchWorkspaceId::parse(&id(5)).unwrap()),
            tabs,
        })
    };

    let page = json!({"type":"panel","panelId":id(8),"content":{"kind":"web","url":null,"machine":"local"}});
    let area = json!({"type":"tabs","terminalContextId":id(2),"tabs":[{"tabId":id(3),"label":null,"root":page}]});
    let mut completed = receipt(vec![WorkbenchTabId::parse(&id(3)).unwrap()]);
    completed.stage = "complete";
    completed.recovery = json!({"outcome":"preserved"});
    completed.record(
        "replace",
        with(
            json!({"kind":"workspace-close-accepted","closeRequestId":id(9),"workspaceId":id(5),
            "terminalContextId":id(2),"acceptedRevision":"4"}),
        ),
    );
    completed.record(
        "replace-status",
        json!({"closeRequestId":id(9),"status":{"kind":"closed","revision":"5"}}),
    );
    completed.layout = Some(json!({"workspaceId":id(5),"floating":[],
        "root":{"type":"split","direction":"right","ratio":0.5,"first":area,"second":{"type":"file-bar","areaId":null}}}));
    let output = completed.emit(None, OutputFormat::Json, Locale::EnUs);
    let document: Value = serde_json::from_slice(&output.stdout).unwrap();
    schema.validate(&document).unwrap();
    assert_eq!(document["result"]["newTabIds"], json!([id(3)]));
    assert!(document["result"].get("newTabId").is_none());

    let mut refused = receipt(vec![]);
    refused.stage = "replace";
    refused.record(
        "replace",
        with(json!({"kind":"rejected","revision":"4","reason":"page-unsaved"})),
    );
    let failure = || super::super::error(FailureKind::Rejected, "page-unsaved");
    let output = refused.emit(Some(failure()), OutputFormat::Json, Locale::EnUs);
    schema
        .validate(&serde_json::from_slice(&output.stdout).unwrap())
        .unwrap();
    let text = refused.emit(Some(failure()), OutputFormat::Text, Locale::EnUs);
    assert_eq!((output.status, text.status), (3, 3));
    assert!(text.stderr.contains("Nothing was changed."));
}
