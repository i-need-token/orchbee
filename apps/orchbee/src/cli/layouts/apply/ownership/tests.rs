use super::*;
use serde_json::{Value, json};
fn id(n: u32) -> String {
    format!("{n:032x}")
}

#[test]
fn known_shared_ratio_receipt_advances_only_its_exact_owned_split() {
    use orchbee_workbench_protocol::{
        ClientLayoutAdjustment, ClientLayoutChange, ClientSplitChange, WorkbenchRevision,
        WorkbenchSplitRatio,
    };
    let snapshot: Snapshot = orchbee_workbench_protocol::parse_snapshot(
        &serde_json::to_vec(
            &serde_json::from_str::<Value>(include_str!(
                "../../../../../../../schemas/workbench/v1/workbench-conformance-v1.json"
            ))
            .unwrap()["documents"]["snapshot-full-r2"],
        )
        .unwrap(),
    )
    .unwrap();
    let context = &snapshot.terminal_contexts[1];
    let before = &context.tabs[0];
    let PanelNode::Split {
        split_id,
        children,
        ratio,
        ..
    } = &before.root
    else {
        panic!()
    };
    let adjustment = ClientLayoutAdjustment {
        terminal_context_id: context.terminal_context_id.clone(),
        tab_id: before.tab_id.clone(),
        workbench_revision: WorkbenchRevision::new(3),
        selected: false,
        change: ClientLayoutChange::Split {
            split: ClientSplitChange {
                split_id: split_id.clone(),
                first_slot_id: children[0].slot_id.clone(),
                second_slot_id: children[1].slot_id.clone(),
                previous_ratio: *ratio,
                ratio: WorkbenchSplitRatio::new(0.7).unwrap(),
            },
        },
    };
    let candidate = with_ratio(before, &context.terminal_context_id, &adjustment).unwrap();
    let mut value = serde_json::to_value(before).unwrap();
    value["root"]["ratio"] = json!(0.7);
    assert_eq!(serde_json::to_value(candidate).unwrap(), value);
    for case in ["tab", "context", "split", "first", "second", "previous"] {
        let mut corrupt = serde_json::to_value(&adjustment).unwrap();
        match case {
            "tab" => corrupt["tabId"] = json!(id(999)),
            "context" => corrupt["terminalContextId"] = json!(id(999)),
            "previous" => corrupt["change"]["split"]["previousRatio"] = json!(0.3),
            other => {
                corrupt["change"]["split"][match other {
                    "split" => "splitId",
                    "first" => "firstSlotId",
                    _ => "secondSlotId",
                }] = json!(id(999))
            }
        }
        assert!(
            with_ratio(
                before,
                &context.terminal_context_id,
                &serde_json::from_value(corrupt).unwrap()
            )
            .is_err(),
            "{case}"
        );
    }
    assert_eq!(
        serde_json::to_value(before).unwrap()["root"].get("ratio"),
        None
    );
}
fn input() -> Value {
    json!({"type":"panel","primary":{"name":"Empty","start":false},
    "children":[{"name":"Child","label":"Manual","start":true}]})
}
fn plan() -> crate::cli::layouts::template::Plan {
    crate::cli::layouts::template::parse(&serde_json::to_vec(&input()).unwrap())
        .unwrap()
        .plan()
}
fn tab() -> Tab {
    serde_json::from_value(json!({"tabId":id(1),"label":"Tab","pinned":false,"groupId":null,
    "root":{"kind":"panel","panelId":id(2),"primaryPresentation":{"customLabel":null,"presentationId":id(3),"label":"Empty","binding":null},
    "childPresentations":[{"presentationId":id(4),"label":"Child","customLabel":"Manual","binding":null}]}})).unwrap()
}
/// A replaced Workspace is the workflow's own only while its Areas, their shares and sides and every
/// Tab's place and label are the template's; its Tabs come in the template's order, docked first.
#[test]
fn a_replaced_workspace_must_hold_exactly_its_template() {
    let mut value = serde_json::from_str::<Value>(include_str!(
        "../../../../../../../schemas/workbench/v1/workbench-conformance-v1.json"
    ))
    .unwrap()["documents"]["snapshot-full-r2"]
        .take();
    for context in value["terminalContexts"].as_array_mut().unwrap() {
        context["tabs"][0]["pinned"] = json!(false);
        context["tabs"][0]["groupId"] = Value::Null;
    }
    let parse = |value: &Value| -> Snapshot {
        orchbee_workbench_protocol::parse_snapshot(&serde_json::to_vec(value).unwrap()).unwrap()
    };
    let workspace = WorkbenchWorkspaceId::parse(&"3".repeat(32)).unwrap();
    let tabs = |label: &str| {
        vec![WorkbenchTemplateTab {
            label: WorkbenchLabel::parse(label).unwrap(),
            automatic_label: false,
            layout: plan().layout,
        }]
    };
    let template = |first: &str, ratio: f64, floating: Vec<WorkbenchFloatingAreaTemplate>| {
        WorkbenchWorkspaceLayoutTemplate::new(
            WorkbenchAreaTemplate::Split {
                children: Box::new([
                    WorkbenchAreaTemplate::Tabs { tabs: tabs(first) },
                    WorkbenchAreaTemplate::FileBar {},
                ]),
                orientation: PanelOrientation::Horizontal,
                ratio: orchbee_workbench_protocol::WorkbenchSplitRatio::new(ratio).unwrap(),
            },
            floating,
        )
        .unwrap()
    };
    let labels = |value: &Value, template: &WorkbenchWorkspaceLayoutTemplate| {
        placed(&parse(value), &workspace, template)
            .map(|tabs| {
                tabs.into_iter()
                    .map(|(_, tab)| tab.label.clone())
                    .collect::<Vec<_>>()
            })
            .map_err(|failure| failure.kind)
    };
    let changed = Err(crate::cli::FailureKind::Denied);

    // Without a layout of its own a Workspace holds the implicit one.
    assert_eq!(
        labels(&value, &template("Shell", 0.5, vec![])),
        Ok(vec!["Shell".to_owned()])
    );
    assert_eq!(labels(&value, &template("Shell", 0.3, vec![])), changed);
    assert_eq!(labels(&value, &template("Other", 0.5, vec![])), changed);

    // The second Workspace's Area floats here, so that its Tab comes after the docked one.
    let floats = |label: &str| vec![WorkbenchFloatingAreaTemplate::Tabs { tabs: tabs(label) }];
    let full = template("Shell", 0.3, floats("Split"));
    let mut own = value;
    own["navigation"]["workspaces"][0]["layout"] = json!({
        "root":{"kind":"split","splitId":id(70),"orientation":"horizontal","ratio":0.3,"children":[
            {"slotId":id(71),"node":{"kind":"tabs","terminalContextId":"3".repeat(32)}},
            {"slotId":id(72),"node":{"kind":"file-bar","areaId":id(73)}}]},
        "floating":[{"kind":"tabs","terminalContextId":"6".repeat(32)}]});
    own["navigation"]["workspaces"]
        .as_array_mut()
        .unwrap()
        .pop();
    assert_eq!(
        labels(&own, &full),
        Ok(vec!["Shell".to_owned(), "Split".to_owned()])
    );
    for other in [
        template("Shell", 0.5, floats("Split")),
        template("Shell", 0.3, vec![]),
        template("Shell", 0.3, floats("Other")),
    ] {
        assert_eq!(labels(&own, &other), changed);
    }
    own["terminalContexts"][0]["tabs"][0]["pinned"] = json!(true);
    assert_eq!(labels(&own, &full), changed);
}
#[test]
fn materialization_must_match_every_member_label_and_unbound_state() {
    let expected = tab();
    let plan = plan();
    let (panels, splits) = materialized(&plan, &expected.root).unwrap();
    assert_eq!(panels, [WorkbenchPanelId::parse(&id(2)).unwrap()]);
    assert!(splits.is_empty());
    let root = serde_json::to_value(expected.root).unwrap();
    for (pointer, value) in [
        ("/primaryPresentation/label", json!("Wrong")),
        ("/childPresentations/0/customLabel", json!("Changed")),
        (
            "/childPresentations/0/binding",
            json!({"terminalId":id(5),"workerId":id(6)}),
        ),
    ] {
        let mut changed = root.clone();
        *changed.pointer_mut(pointer).unwrap() = value;
        assert!(
            materialized(&plan, &serde_json::from_value(changed).unwrap()).is_err(),
            "{pointer}"
        );
    }
}
#[test]
fn binding_adopts_only_one_exact_members_binding_and_no_other_tree_change() {
    let before = tab();
    let mut value = serde_json::to_value(&before).unwrap();
    value["root"]["childPresentations"][0]["binding"] =
        json!({"terminalId":id(5),"workerId":id(6)});
    // The Server commits the launched program with the binding it names.
    value["root"]["childPresentations"][0]["launchProgram"] = json!("pwsh.exe");
    let after: Tab = serde_json::from_value(value.clone()).unwrap();
    let panel = WorkbenchPanelId::parse(&id(2)).unwrap();
    let presentation = TerminalPresentationId::parse(&id(4)).unwrap();
    assert_eq!(bind(&before, &after, &panel, &presentation).unwrap(), after);
    assert!(bind(&after, &after, &panel, &presentation).is_err());
    for (pointer, new) in [
        ("/pinned", json!(true)),
        ("/root/primaryPresentation/label", json!("Concurrent")),
        ("/root/childPresentations/0/presentationId", json!(id(9))),
        ("/root/childPresentations/0/customLabel", json!("Other")),
    ] {
        let mut changed = value.clone();
        *changed.pointer_mut(pointer).unwrap() = new;
        assert!(
            bind(
                &before,
                &serde_json::from_value(changed).unwrap(),
                &panel,
                &presentation
            )
            .is_err(),
            "{pointer}"
        );
    }
    // The Server's failure fact on the launched binding is that launch's own outcome; the same fact
    // on any other Presentation is not.
    let failure = json!({"executable":null,"reason":"terminal-create-failed"});
    let mut failed = value.clone();
    failed["root"]["childPresentations"][0]["launchFailure"] = failure.clone();
    let failed: Tab = serde_json::from_value(failed).unwrap();
    assert_eq!(
        bind(&before, &failed, &panel, &presentation).unwrap(),
        failed
    );
    assert_eq!(with_launch_failures(&after, &failed), failed);
    assert_ne!(with_launch_failures(&before, &failed), failed);
    let mut elsewhere = value;
    elsewhere["root"]["primaryPresentation"]["launchFailure"] = failure;
    assert!(
        bind(
            &before,
            &serde_json::from_value(elsewhere.clone()).unwrap(),
            &panel,
            &presentation
        )
        .is_err()
    );
    elsewhere["root"]["primaryPresentation"]["launchProgram"] = json!("cmd.exe");
    assert!(
        bind(
            &before,
            &serde_json::from_value(elsewhere).unwrap(),
            &panel,
            &presentation
        )
        .is_err()
    );
}
#[test]
fn final_observation_requires_child_order_start_intent_and_labels() {
    let plan = plan();
    let panels = [WorkbenchPanelId::parse(&id(2)).unwrap()];
    let mut observed = input();
    observed["panelId"] = json!(id(2));
    assert!(matches_template(&plan, &panels, &observed));
    for (pointer, new) in [
        ("/primary/start", json!(true)),
        ("/children/0/label", json!("Changed")),
        ("/children", json!([])),
        ("/panelId", json!(id(8))),
    ] {
        let mut changed = observed.clone();
        *changed.pointer_mut(pointer).unwrap() = new;
        assert!(!matches_template(&plan, &panels, &changed), "{pointer}");
    }
}
/// The fences take only what the Session records on its own about a file or page: the view a window
/// names for a file placed by its path, and the address and title a page reports. A changed name,
/// path, view, machine or profile is someone's edit.
#[test]
fn fences_take_only_what_files_and_pages_report() {
    let before: Tab = serde_json::from_value(json!({"tabId":id(1),"label":"Tab","pinned":false,
        "groupId":null,"root":{"kind":"split","splitId":id(2),"orientation":"horizontal","ratio":0.5,
        "children":[
            {"slotId":id(3),"node":{"kind":"panel","panelId":id(4),"content":{"kind":"file",
                "contentId":id(5),"label":"notes.md","machine":"local","path":"C:\\notes.md"}}},
            {"slotId":id(6),"node":{"kind":"panel","panelId":id(7),"content":{"kind":"web",
                "contentId":id(8),"machine":"local","profile":{"kind":"default"},"title":""}}}]}}))
    .unwrap();
    let mut value = serde_json::to_value(&before).unwrap();
    let file = "/root/children/0/node/content";
    let page = "/root/children/1/node/content";
    value.pointer_mut(file).unwrap()["editor"] = json!("view");
    value.pointer_mut(page).unwrap()["url"] = json!("http://localhost:5173/login");
    value.pointer_mut(page).unwrap()["title"] = json!("Sign in");
    let after: Tab = serde_json::from_value(value.clone()).unwrap();
    assert_eq!(with_content_reports(&before, &after), after);
    for (content, field, new) in [
        (file, "editor", json!("other view")),
        (file, "label", json!("other.md")),
        (file, "path", json!("C:\\other.md")),
        (page, "machine", json!(id(9))),
        (page, "profile", json!({"kind":"named","profileId":id(9)})),
    ] {
        let mut changed = value.clone();
        changed.pointer_mut(content).unwrap()[field] = new;
        let changed: Tab = serde_json::from_value(changed).unwrap();
        assert_ne!(with_content_reports(&after, &changed), changed, "{field}");
    }
}
