# Quantity support plan

## Scope and assumption

“Active list” means the app’s Shopping List: items marked `inCart`. Items shown in the Shopping List can have quantities, even if they originated in a special list. Special-list pages remain quantity-free.

## Plan

1. **Separate remembered units from list quantities.** In `web/src/lib/core/types.ts`, represent the preferred unit separately from an optional quantity override. Treat a missing override as quantity `1`, so existing Automerge documents need no migration. Preserve the preferred unit when an item leaves the Shopping List; clear its quantity override.

   `deleteFromCart` in `web/src/lib/core/index.ts` deletes one-off “rare” items. To remember their units after deletion, store their unit preference separately, keyed by normalized item name; persistent items can keep their preference with the item.

2. **Update active-list item flows.** In `web/src/pages/main.svelte` and `web/src/lib/core/index.ts`, ensure newly added items start at the default quantity, and re-adding an existing item resets its quantity while retaining its preferred unit. Moving items between lists should not carry over an active-list quantity.

3. **Add quantity editing and display.** In `web/src/lib/components/cart-item.svelte`, add a long-press editor for amount and unit, with an accessible way to open it without long-pressing. Avoid triggering it from the checkbox, and account for touch cancellation and drag interactions. Show the amount only when it differs from the default—for example, hide `1` with the default unit, but show `2 boxes` or `1 box` if the unit was changed.

4. **Keep special-list pages unchanged.** `web/src/lib/components/list-item.svelte` and `web/src/pages/list.svelte` should not display or maintain quantities for items that are only in a special list.

5. **Verify behavior.** Add focused tests for default-hidden quantities, editing amount/unit, unit retention after removal and re-add, quantity reset on re-add, special-list exclusion, and compatibility with older records that lack the new fields.
