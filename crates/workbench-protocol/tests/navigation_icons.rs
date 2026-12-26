use orchbee_workbench_protocol::*;
use serde_json::{Value, json};

const REQUEST_ID: &str = "00000000000000000000000000000001";
const SESSION_ID: &str = "00000000000000000000000000000002";

#[test]
fn navigation_icons_shared_corpus_and_carrier_kinds() {
    let corpus: Value = serde_json::from_str(include_str!(
        "../../../schemas/workbench/v1/workbench-navigation-icons-conformance-v1.json"
    ))
    .unwrap();
    for (key, expected) in [("valid", true), ("invalid", false)] {
        for case in corpus[key].as_array().unwrap() {
            let bytes = serde_json::to_vec(&case["document"]).unwrap();
            let actual = if case["direction"] == "request" {
                parse_workbench_request(&bytes).is_ok()
            } else {
                parse_workbench_response(&bytes).is_ok()
            };
            assert_eq!(actual, expected, "{}", case["name"]);
        }
    }
    let document = |name: &str| {
        let case = corpus["valid"]
            .as_array()
            .unwrap()
            .iter()
            .find(|case| case["name"] == name)
            .unwrap();
        serde_json::to_vec(&case["document"]).unwrap()
    };
    let request = parse_workbench_request(&document("choose-workspace-picture")).unwrap();
    let response = parse_workbench_response(&document("current-choices")).unwrap();
    let mut bytes = Vec::new();
    write_workbench_request(&mut bytes, &request).unwrap();
    assert_eq!(&bytes[6..8], &97_u16.to_be_bytes());
    assert_eq!(
        read_workbench_request(&mut bytes.as_slice()).unwrap(),
        request
    );
    bytes.clear();
    write_workbench_response(&mut bytes, &response).unwrap();
    assert_eq!(&bytes[6..8], &98_u16.to_be_bytes());
    assert_eq!(
        read_workbench_response(&mut bytes.as_slice()).unwrap(),
        response
    );

    // A choice the Server does not keep still parses as a request, and names why it is not kept.
    for (name, refusal) in [
        ("choose-unkept-color-still-parses", "invalid-choice"),
        ("choose-unkept-picture-still-parses", "invalid-choice"),
    ] {
        let WorkbenchRequest::NavigationIcons(NavigationIconsRequest {
            action:
                NavigationIconsAction::Choose {
                    choice: Some(choice),
                    ..
                },
            ..
        }) = parse_workbench_request(&document(name)).unwrap()
        else {
            panic!("{name}: not a choice");
        };
        assert_eq!(json!(choice.refusal()), json!(refusal), "{name}");
    }
}

/// The address of a picture whose data decodes to `bytes` bytes.
fn picture_of(bytes: usize) -> String {
    let tail = match bytes % 3 {
        0 => "",
        1 => "AA==",
        _ => "AAA=",
    };
    format!("data:image/png;base64,{}{tail}", "AAAA".repeat(bytes / 3))
}

fn current(workspaces: Vec<Value>, projects: Vec<Value>) -> Vec<u8> {
    serde_json::to_vec(&json!({
        "kind": "workbench.navigation-icons.result",
        "protocolVersion": 1,
        "requestId": REQUEST_ID,
        "sessionId": SESSION_ID,
        "outcome": {
            "kind": "current",
            "icons": { "revision": "1", "projects": projects, "workspaces": workspaces },
        },
    }))
    .unwrap()
}

fn pictures(count: usize) -> Vec<Value> {
    (0..count)
        .map(|index| {
            json!({
                "workspaceId": format!("{:032x}", index + 1),
                "choice": {
                    "color": "#3b82f6",
                    "picture": {
                        "kind": "image",
                        "source": picture_of(MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES),
                    },
                },
            })
        })
        .collect()
}

/// One picture and all pictures together are bounded by the bytes they decode to, a picture past
/// its bound still reaches the Server as a request, and the fullest choices a Session can keep fit
/// the result a Server publishes.
#[test]
fn navigation_icon_pictures_are_bounded_by_decoded_bytes() {
    let choice = |bytes: usize| NavigationIconChoice {
        color: None,
        picture: Some(NavigationIconPicture::Image {
            source: picture_of(bytes),
        }),
    };
    let largest = choice(MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES);
    assert_eq!(largest.image_bytes(), MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES);
    assert_eq!(largest.refusal(), None);
    let past = choice(MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES + 1);
    assert_eq!(past.refusal(), Some(NavigationIconsFailure::ImageTooLarge));
    let request = serde_json::to_vec(&json!({
        "kind": "workbench.navigation-icons",
        "protocolVersion": 1,
        "requestId": REQUEST_ID,
        "sessionId": SESSION_ID,
        "action": {
            "kind": "choose",
            "target": { "kind": "workspace", "workspaceId": format!("{:032x}", 1) },
            "choice": { "picture": { "kind": "image", "source": picture_of(2 * MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES) } },
        },
    }))
    .unwrap();
    assert!(parse_workbench_request(&request).is_ok());

    let full = MAXIMUM_NAVIGATION_ICON_IMAGES_BYTES / MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES;
    assert_eq!(
        full * MAXIMUM_NAVIGATION_ICON_IMAGE_BYTES,
        MAXIMUM_NAVIGATION_ICON_IMAGES_BYTES
    );
    assert!(parse_workbench_response(&current(pictures(full), Vec::new())).is_ok());
    let mut one_more = pictures(full);
    one_more.push(json!({
        "workspaceId": format!("{:032x}", full + 1),
        "choice": { "picture": { "kind": "image", "source": picture_of(1) } },
    }));
    assert!(parse_workbench_response(&current(one_more, Vec::new())).is_err());

    // Every Project and Workspace with a choice, each with the longest characters as JSON writes
    // them, and the pictures at their bound together.
    let longest = json!({
        "color": "#3b82f6",
        "picture": {
            "kind": "letters",
            "text": "\"".repeat(MAXIMUM_NAVIGATION_ICON_LETTERS_BYTES),
        },
    });
    let mut workspaces = pictures(full);
    workspaces.extend((full..MAXIMUM_WORKSPACES).map(
        |index| json!({ "workspaceId": format!("{:032x}", index + 1), "choice": longest.clone() }),
    ));
    let projects = (0..MAXIMUM_PROJECTS)
        .map(|index| json!({ "projectId": format!("{:032x}", index + 1), "choice": longest.clone() }))
        .collect();
    let fullest = current(workspaces, projects);
    assert!(fullest.len() <= MAXIMUM_ENCODED_NAVIGATION_ICONS_RESULT_BYTES);
    assert!(parse_workbench_response(&fullest).is_ok());
}
