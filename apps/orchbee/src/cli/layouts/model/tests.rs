use super::*;

fn id(value: usize) -> String {
    format!("{value:032x}")
}
fn panel(next: &mut usize) -> PanelNode {
    *next += 1;
    serde_json::from_value(json!({"kind":"panel","panelId":id(*next),
        "childPresentations":[],"primaryPresentation":{"presentationId":id(*next),
        "label":"automatic","customLabel":"manual","binding":{"terminalId":id(*next),"workerId":id(999)}}})).unwrap()
}
fn branch(first: PanelNode, second: PanelNode, next: &mut usize) -> PanelNode {
    *next += 1;
    serde_json::from_value(
        json!({"kind":"split","splitId":id(*next),"orientation":"horizontal","ratio":0.3,
        "children":[{"slotId":id(*next*2),"node":first},{"slotId":id(*next*2+1),"node":second}]}),
    )
    .unwrap()
}
fn balanced(count: usize, next: &mut usize) -> PanelNode {
    if count == 1 {
        return panel(next);
    }
    let first = balanced(count / 2, next);
    let second = balanced(count - count / 2, next);
    branch(first, second, next)
}
fn observations(root: &PanelNode) -> BTreeMap<TerminalPresentationId, Leaf> {
    leaves(root)
        .unwrap()
        .iter()
        .filter(|(_, member)| member.binding.is_some())
        .map(|(_, member)| {
            (
                member.presentation_id.clone(),
                Leaf {
                    cwd: None,
                    launch: None,
                },
            )
        })
        .collect()
}

#[test]
fn export_preserves_order_orientation_shared_ratio_manual_label_and_literal_argv() {
    let mut next = 0;
    let mut root = balanced(3, &mut next);
    let PanelNode::Split { children, .. } = &mut root else {
        panic!()
    };
    let PanelNode::Split { orientation, .. } = &mut children[1].node else {
        panic!()
    };
    *orientation = PanelOrientation::Vertical;
    let mut facts = observations(&root);
    let first = leaves(&root).unwrap()[0].0.clone();
    facts.insert(
        leaves(&root).unwrap()[0].1.presentation_id.clone(),
        Leaf {
            cwd: Some("C:\\目录 空格".into()),
            launch: Some(
                LaunchSelection::new(
                    "C:\\Program Files\\shell.exe".into(),
                    vec!["".into(), "quoted \" text".into(), "中文".into()],
                )
                .unwrap(),
            ),
        },
    );
    let result = shared_tree(&root, &facts).unwrap();
    assert_eq!(result["direction"], "right");
    assert_eq!(result["ratio"], 0.3);
    assert_eq!(result["second"]["direction"], "down");
    assert_eq!(
        result["first"],
        json!({"type":"panel","panelId":first,"children":[],"primary":{"presentationId":first,"name":"automatic","start":true,"label":"manual",
        "cwd":"C:\\目录 空格","command":["C:\\Program Files\\shell.exe","","quoted \" text","中文"],"env":{}}})
    );
    assert!(
        result["second"]["first"]["primary"]
            .get("cwd")
            .unwrap()
            .is_null()
    );
    assert!(
        result["second"]["first"]["primary"]
            .get("command")
            .unwrap()
            .is_null()
    );
    assert_eq!(result["second"]["first"]["primary"]["env"], json!({}));
}

#[test]
fn export_refuses_missing_extra_or_replaced_observations_instead_of_guessing() {
    let root = balanced(3, &mut 0);
    let mut facts = observations(&root);
    let removed = facts.pop_first().unwrap();
    assert_eq!(shared_tree(&root, &facts), Err("layout-changed"));
    facts.insert(TerminalPresentationId::parse(&id(777)).unwrap(), removed.1);
    assert_eq!(shared_tree(&root, &facts), Err("layout-changed"));
}

#[test]
fn portable_bounds_are_checked_before_terminal_reads_and_never_drop_child_presentations() {
    assert_eq!(leaves(&balanced(24, &mut 0)).unwrap().len(), 24);
    assert!(matches!(
        leaves(&balanced(25, &mut 0)),
        Err("layout-too-large")
    ));
    let mut next = 0;
    let mut root = panel(&mut next);
    for _ in 1..MAX_DEPTH {
        let other = panel(&mut next);
        root = branch(root, other, &mut next);
    }
    assert!(leaves(&root).is_ok());
    let other = panel(&mut next);
    root = branch(root, other, &mut next);
    assert!(matches!(leaves(&root), Err("layout-too-large")));
    let mut root = panel(&mut next);
    let PanelNode::Panel(found_panel) = &mut root else {
        panic!()
    };
    let Some(found_terminal) = found_panel.sole_terminal_mut() else {
        panic!()
    };
    let primary_presentation = &mut found_terminal.primary_presentation;
    let child_presentations = &mut found_terminal.child_presentations;
    let mut child = primary_presentation.clone();
    child.presentation_id = TerminalPresentationId::parse(&id(9999)).unwrap();
    child.binding = None;
    child_presentations.push(child);
    assert_eq!(leaves(&root).unwrap().len(), 2);
    let value = shared_tree(&root, &observations(&root)).unwrap();
    assert_eq!(value["primary"]["start"], true);
    assert_eq!(value["children"][0]["start"], false);
    assert!(value["children"][0].get("command").unwrap().is_null());
    let plan = crate::cli::layouts::template::parse(&serde_json::to_vec(&value).unwrap())
        .unwrap()
        .plan();
    let mut members = plan.leaves[0].members();
    assert!(members.next().expect("primary").start);
    assert!(!members.next().expect("child").start);
}

/// A file or a page Panel names only what opens it again: a page's address without query and
/// fragment, a Temporary page as a blank page, and never a profile, opener, title or editor state.
/// A view without a file has nothing to name and is refused before any read. Both export scopes
/// fit the closed document.
#[test]
fn file_and_page_panels_export_only_what_opens_them_again() {
    let content = |panel: usize, content: Value| -> PanelNode {
        serde_json::from_value(json!({"kind":"panel","panelId":id(panel),"content":content}))
            .unwrap()
    };
    let file = content(
        1,
        json!({"kind":"file","contentId":id(101),"editor":"view","label":"notes.md",
            "machine":"local","path":"C:\\notes.md"}),
    );
    let page = content(
        2,
        json!({"kind":"web","contentId":id(102),"machine":id(30),
            "profile":{"kind":"named","profileId":id(31)},"title":"Docs",
            "opener":{"kind":"page","contentId":id(103)},"url":"https://example.com/a?token=1#part"}),
    );
    let temporary = content(
        3,
        json!({"kind":"web","contentId":id(104),"machine":"local",
            "profile":{"kind":"temporary","temporaryId":id(32)},"title":"Login",
            "url":"https://example.com/login"}),
    );
    let mut next = 10;
    let pair = branch(file, page, &mut next);
    let root = branch(pair, temporary, &mut next);
    assert!(portable(&root));
    assert!(leaves(&root).unwrap().is_empty());
    let tree = shared_tree(&root, &BTreeMap::new()).unwrap();
    assert_eq!(
        tree["first"]["first"],
        json!({"type":"panel","panelId":id(1),
            "content":{"kind":"file","path":"C:\\notes.md","machine":"local","label":"notes.md"}})
    );
    assert_eq!(
        tree["first"]["second"]["content"],
        json!({"kind":"web","url":"https://example.com/a","machine":id(30)})
    );
    assert_eq!(
        tree["second"]["content"],
        json!({"kind":"web","url":null,"machine":"local"})
    );
    let changes = content(
        4,
        json!({"kind":"file","contentId":id(105),"editor":"changes","label":"Changes",
            "machine":"local"}),
    );
    assert!(!portable(&changes));

    let schema: Value =
        serde_json::from_str(include_str!("../../schemas/orchbee.layout.export.json")).unwrap();
    let validator = jsonschema::validator_for(&schema).unwrap();
    let source = |scope: &str| {
        json!({"kind":"layout-observation","scope":scope,"sessionId":id(40),"revision":"7",
            "clientId":null,"viewRevision":null})
    };
    let tab = json!({"schema":"orchbee.layout.export","version":2,"source":source("shared"),
        "result":{"layout":{"workspaceId":id(41),"terminalContextId":id(42),"tabId":id(43),
            "maximized":null,"focusedPanelId":null,"root":tree}}});
    validator.validate(&tab).unwrap();
    let areas: orchbee_workbench_protocol::WorkspaceLayout = serde_json::from_value(json!({
        "root":{"kind":"split","splitId":id(50),"orientation":"vertical","ratio":0.3,"children":[
            {"slotId":id(51),"node":{"kind":"tabs","terminalContextId":id(42)}},
            {"slotId":id(52),"node":{"kind":"file-bar","areaId":id(53)}}]},
        "floating":[{"kind":"tabs","terminalContextId":id(44)},
            {"kind":"file-bar","areaId":id(54),"side":"left"}]}))
    .unwrap();
    let tabs = |terminal_context_id: &WorkbenchTerminalContextId| {
        json!({"type":"tabs","terminalContextId":terminal_context_id,
            "tabs":[{"tabId":id(43),"label":null,"root":tree}]})
    };
    let workspace = json!({"schema":"orchbee.layout.export","version":2,
        "source":source("shared"),"result":{"workspace":{"workspaceId":id(41),
            "root":area_tree(&areas.root,&tabs),
            "floating":areas.floating.iter().map(|area| floating_area(area,&tabs)).collect::<Vec<_>>()}}});
    validator.validate(&workspace).unwrap();
    assert_eq!(
        workspace["result"]["workspace"]["root"]["direction"],
        "down"
    );
    assert_eq!(
        workspace["result"]["workspace"]["floating"][1],
        json!({"type":"file-bar","areaId":id(54),"side":"left"})
    );
    // A Workspace holds no Client's view.
    let mut client = workspace;
    client["source"] = json!({"kind":"layout-observation","scope":"client","sessionId":id(40),
        "revision":"7","clientId":id(45),"viewRevision":"1"});
    assert!(!validator.is_valid(&client));
}
