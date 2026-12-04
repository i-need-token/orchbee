use super::*;

/// Every pane height a drawer can frame a child terminal in, and some it cannot.
const HEIGHTS: std::ops::RangeInclusive<u16> = 2..=120;

#[test]
fn a_moved_start_keeps_one_main_row_and_five_child_rows_and_gives_main_rows_way_first() {
    for height in HEIGHTS {
        let most = height.saturating_sub(6);
        assert_eq!(
            DrawerStart::Initial.gap(height),
            most.min(3),
            "height {height}"
        );
        for gap in 0..=height {
            let start = DrawerStart::at(height, gap);
            // A start keeps the very row it was placed at, within the drawer's bounds.
            assert_eq!(
                start.gap(height),
                gap.clamp(1.min(most), most),
                "height {height}, gap {gap}"
            );
            let drawer = Drawer::within(Rect::new(0, 0, 40, height), start).expect("a drawer fits");
            assert_eq!(drawer.gap.height + drawer.frame.height, height);
            assert!(
                drawer.inner.height >= 5.min(height - 1),
                "height {height}, gap {gap}"
            );
        }
    }
}

#[test]
fn a_key_step_moves_the_edge_five_percent_and_settles_only_at_a_limit() {
    for height in HEIGHTS {
        let step = (height + 10) / 20;
        let mut start = DrawerStart::Initial;
        // Up runs to the one main row kept in view, never past it.
        while let Some(next) = start.stepped(height, true) {
            let (before, after) = (start.gap(height), next.gap(height));
            assert!(
                after < before && before - after <= step.max(1),
                "height {height}"
            );
            start = next;
        }
        assert_eq!(start.gap(height), 1.min(height.saturating_sub(6)));
        // Down runs to the five child rows kept, never past them.
        while let Some(next) = start.stepped(height, false) {
            let (before, after) = (start.gap(height), next.gap(height));
            assert!(
                after > before && after - before <= step.max(1),
                "height {height}"
            );
            start = next;
        }
        assert_eq!(start.gap(height), height.saturating_sub(6));
    }
}

#[test]
fn every_pane_starts_its_drawer_at_the_same_share_of_its_height() {
    let start = DrawerStart::at(40, 20);
    assert_eq!(start.gap(40), 20);
    assert_eq!(start.gap(20), 10);
    assert_eq!(start.gap(80), 40);
    // A pane too short for the share gives up the main terminal's rows first.
    assert_eq!(start.gap(10), 4);
}
