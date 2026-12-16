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
    let Some(found_terminal) = found_panel
        .contents
        .iter_mut()
        .find_map(orchbee_workbench_protocol::PanelContent::terminal_mut)
    else {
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
    assert!(plan.leaves[0].primary.start);
    assert!(!plan.leaves[0].children[0].start);
}
