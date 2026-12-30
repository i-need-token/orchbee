//! Settings of Orchbee's own take nothing from the person.
use super::place;

/// Antigravity takes only the last settings that a run names, and only a run that draws a status line
/// has something to tell.
#[test]
fn settings_go_behind_those_of_the_person() {
    let inline = r#"{"model":"flash"}"#;
    for (arguments, expected) in [
        (&[][..], Some((0, None))),
        (&["--model", "flash", "--continue"], Some((0, None))),
        (
            &["-c", "--settings", "a.json", "-i", "say hi"],
            Some((3, Some("a.json"))),
        ),
        (&["-settings", inline], Some((2, Some(inline)))),
        (
            &["--settings=a.json", "-settings=b.json", "-c"],
            Some((2, Some("b.json"))),
        ),
        (&["-c", "--", "--settings", "a.json", "-p"], Some((0, None))),
        // One without its value is Antigravity's to refuse.
        (&["--settings"], None),
        (&["usage", "--json"], None),
        (&["--model", "flash", "-p", "say hi"], None),
        (&["-prompt=say hi"], None),
        (&["--hub"], None),
        (&["-help"], None),
        (&["--version"], None),
        (&["--gemini_dir", "other"], None),
    ] {
        assert_eq!(place(arguments), expected, "{arguments:?}");
    }
}
