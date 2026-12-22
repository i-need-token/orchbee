use super::*;
use serde_json::{Value, json};

fn id(number: u64) -> String {
    format!("{number:032x}")
}

fn panel_id(number: u64) -> WorkbenchPanelId {
    WorkbenchPanelId::parse(&id(number)).unwrap()
}

fn panel(number: u64) -> Value {
    json!({"kind":"panel","panelId":id(number),
        "primaryPresentation":{"customLabel":null,"presentationId":id(number + 100),
            "label":"shell","binding":null},
        "childPresentations":[]})
}

fn split(number: u64, orientation: &str, ratio: f64, children: [Value; 2]) -> Value {
    let [first, second] = children;
    json!({"kind":"split","splitId":id(number),"orientation":orientation,"ratio":ratio,
        "children":[{"slotId":id(number + 1),"node":first},{"slotId":id(number + 2),"node":second}]})
}

/// Equal shares are equal in the nominal square, so the Panel level with the source's middle is
/// the neighbor, as it is among a TUI's cells.
#[test]
fn a_direction_reaches_the_middle_of_three_equal_panels() {
    let root: PanelNode = serde_json::from_value(split(
        50,
        "horizontal",
        0.5,
        [
            panel(1),
            split(
                60,
                "vertical",
                1.0 / 3.0,
                [panel(2), split(70, "vertical", 0.5, [panel(3), panel(4)])],
            ),
        ],
    ))
    .unwrap();
    let beside = |source, direction| Tree::of_tab(&root).beside(&panel_id(source), direction);
    assert_eq!(beside(1, ClientPanelDirection::Right), Some(panel_id(3)));
    assert_eq!(beside(4, ClientPanelDirection::Left), Some(panel_id(1)));
    assert_eq!(beside(4, ClientPanelDirection::Up), Some(panel_id(3)));
    assert_eq!(beside(4, ClientPanelDirection::Down), None);
}

/// A resize moves the divider on the side the Panel grows toward, and at the Tab's edge the
/// nearest one along that axis, so the edge Panel shrinks.
#[test]
fn a_resize_prefers_the_divider_on_the_growing_side() {
    let root: PanelNode = serde_json::from_value(split(
        50,
        "horizontal",
        0.5,
        [panel(1), split(60, "horizontal", 0.5, [panel(2), panel(3)])],
    ))
    .unwrap();
    let path = |source, direction| {
        divider(&root, &panel_id(source), direction).map(|path| path.indices().to_vec())
    };
    assert_eq!(path(2, ClientPanelDirection::Right), Some(vec![1]));
    assert_eq!(path(2, ClientPanelDirection::Left), Some(vec![]));
    assert_eq!(path(3, ClientPanelDirection::Right), Some(vec![1]));
    assert_eq!(path(1, ClientPanelDirection::Left), Some(vec![]));
    assert_eq!(path(1, ClientPanelDirection::Down), None);
}

/// Past its Area's edge a move lands in what the window shows: the File Bar and an Area hidden on
/// its own leave their place to the next one, while the Areas behind a maximized one keep theirs.
#[test]
fn a_move_past_an_area_follows_what_the_window_shows() {
    let tabs = |number: u64| json!({"kind":"tabs","terminalContextId":id(number)});
    let layout: AreaNode = serde_json::from_value(split(
        50,
        "horizontal",
        0.2,
        [
            json!({"kind":"file-bar","areaId":id(9)}),
            split(
                60,
                "horizontal",
                0.4,
                [tabs(11), split(70, "horizontal", 0.5, [tabs(12), tabs(13)])],
            ),
        ],
    ))
    .unwrap();
    let area = |number: u64, visibility: &str, maximized: bool| {
        json!({"terminalContextId":id(number),"shownTabId":id(number + 10),
            "visibility":visibility,"maximized":maximized,"focusedPanelId":id(number + 20),
            "maximizedPanelId":null,"terminals":[]})
    };
    let reached = |areas: Value, direction| {
        let view: ClientWorkspaceView = serde_json::from_value(json!({"workspaceId":id(4),
            "workbenchRevision":"12","shown":true,"window":null,
            "focus":{"kind":"area","terminalContextId":id(11)},"areas":areas,
            "fileBar":{"visibility":"visible","view":"explorer","followsPresentationId":null},
            "peek":{"state":"none"}}))
        .unwrap();
        let context = WorkbenchTerminalContextId::parse(&id(11)).unwrap();
        beyond(&layout, &view, (&context, &panel_id(31)), direction).map(|intent| {
            let ClientViewIntent::Panel { panel_id, .. } = intent else {
                panic!("a Panel of the Area beside")
            };
            panel_id
        })
    };
    let shown = json!([
        area(11, "visible", false),
        area(12, "hidden", false),
        area(13, "visible", false)
    ]);
    assert_eq!(
        reached(shown.clone(), ClientPanelDirection::Right),
        Some(panel_id(33))
    );
    assert_eq!(reached(shown, ClientPanelDirection::Left), None);
    let maximized = json!([
        area(11, "visible", true),
        area(12, "hidden", false),
        area(13, "hidden", false)
    ]);
    assert_eq!(
        reached(maximized, ClientPanelDirection::Right),
        Some(panel_id(32))
    );
}
