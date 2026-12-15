use super::{BoxGrip, DrawnFloatingBox, FloatingBoxDrag, MINIMUM_BOX, floating_box};
use orchbee_workbench_protocol::WorkbenchTerminalContextId;
use ratatui::layout::Rect;

#[test]
fn a_box_stays_inside_the_layout_off_its_last_row_and_no_smaller_than_the_minimum() {
    let layout = Rect::new(10, 2, 80, 30);
    let area = floating_box(layout, None, 3);
    assert_eq!(area.intersection(layout), area);
    assert!(area.bottom() < layout.bottom());
    let target = DrawnFloatingBox::new(
        Rect::new(0, 0, 100, 40),
        WorkbenchTerminalContextId::parse("00000000000000000000000000000001").unwrap(),
        layout,
        area,
        false,
    );

    let mut moved = FloatingBoxDrag::begin(target.clone(), BoxGrip::Title, area.x + 2, area.y)
        .expect("the title row begins a move");
    moved.update(500, 500);
    assert_eq!((moved.area.right(), moved.area.bottom()), (90, 31));
    assert_eq!(
        (moved.area.width, moved.area.height),
        (area.width, area.height)
    );
    moved.update(0, 0);
    assert_eq!((moved.area.x, moved.area.y), (10, 2));

    let corner = (area.right() - 1, area.bottom() - 1);
    let mut sized = FloatingBoxDrag::begin(target.clone(), BoxGrip::Corner, corner.0, corner.1)
        .expect("the corner begins a size");
    sized.update(0, 0);
    assert_eq!((sized.area.width, sized.area.height), MINIMUM_BOX);
    sized.update(500, 500);
    assert_eq!((sized.area.right(), sized.area.bottom()), (90, 31));
    assert_eq!((sized.area.x, sized.area.y), (area.x, area.y));

    let expanded = DrawnFloatingBox {
        expanded: true,
        ..target
    };
    let mut held = FloatingBoxDrag::begin(expanded, BoxGrip::Title, area.x, area.y)
        .expect("an expanded title row still counts clicks");
    held.update(area.x + 5, area.y + 5);
    assert!(!held.moved());
}
