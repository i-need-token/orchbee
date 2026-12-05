# TUI Module Layers

Status: accepted layer and lateral-import contract for this crate.

This document is the owner-local contract that
[module boundaries](../../../docs/MODULE-BOUNDARIES.md#native-source-trees) requires for this
crate.

## Layers

The crate uses the
[Workbench Client layers](../../../apps/orchbee/crates/workbench-client/docs/module-layers.md#layers)
and their
[dependency rules](../../../apps/orchbee/crates/workbench-client/docs/module-layers.md#dependency-rules).
Each module names its layer in its own file, as those rules describe, and the Workbench Client's
[state owners](../../../apps/orchbee/crates/workbench-client/docs/module-layers.md#state-owners)
table names this crate's owners with the `orchbee_tui::` prefix.
