<script lang="ts">
  import { Button } from '$lib/components/ui/button'
  import { Checkbox } from '$lib/components/ui/checkbox'
  import * as Drawer from '$lib/components/ui/drawer'
  import Input from '$lib/components/ui/input/input.svelte'
  import type { Item, QuantityUnit } from '$src/lib/core/types'
  import { toast } from 'svelte-sonner'
  import CircleX from '@lucide/svelte/icons/circle-x'
  import Pencil from '@lucide/svelte/icons/pencil'
  import ShoppingBasket from '@lucide/svelte/icons/shopping-basket'
  import { isRare } from '$src/lib/core/types'
  import {
    DEFAULT_QUANTITY_UNIT,
    formatCartQuantity,
    formatQuantityUnit,
    QUANTITY_UNITS
  } from '$src/lib/core/quantity'

  interface Props {
    i: number
    itemId: string
    item: Item
    togglePurchased: () => void
    deleteCartItem: () => void
    onEdit?: (id: string) => void
    updateQuantity: (quantity: number) => void
    updateQuantityUnit: (unit: QuantityUnit) => void
  }
  let {
    i,
    itemId,
    item,
    togglePurchased,
    deleteCartItem,
    onEdit,
    updateQuantity,
    updateQuantityUnit
  }: Props = $props()

  let checkboxId = $derived(`cart-item-${itemId}`)
  let quantityDrawerOpen = $state(false)
  let quantityDraft = $state(1)
  let unitDraft = $state<QuantityUnit>(DEFAULT_QUANTITY_UNIT)
  let longPressTimer: ReturnType<typeof setTimeout> | null = null
  let longPressTriggered = false
  let suppressPurchasedClick = false

  function openQuantityEditor() {
    quantityDraft = item.quantity ?? 1
    unitDraft = formatQuantityUnit(item.quantityUnit)
    quantityDrawerOpen = true
  }

  function beginLongPress(event: PointerEvent) {
    if (event.button !== 0) return

    longPressTriggered = false
    if (longPressTimer) clearTimeout(longPressTimer)
    longPressTimer = setTimeout(() => {
      longPressTriggered = true
      suppressPurchasedClick = true
      openQuantityEditor()
    }, 500)
  }

  function endLongPress() {
    if (longPressTimer) clearTimeout(longPressTimer)
    longPressTimer = null
    if (longPressTriggered) {
      setTimeout(() => {
        suppressPurchasedClick = false
      }, 0)
    }
    longPressTriggered = false
  }

  function handleItemClick(event: MouseEvent) {
    if (suppressPurchasedClick) {
      event.preventDefault()
      event.stopPropagation()
      suppressPurchasedClick = false
      return
    }
    togglePurchased()
  }

  function saveQuantity() {
    const quantity = Number(quantityDraft)
    if (!Number.isFinite(quantity) || quantity <= 0) {
      toast.error('Quantity must be greater than zero')
      return
    }

    updateQuantity(quantity)
    updateQuantityUnit(unitDraft)
    quantityDrawerOpen = false
  }
</script>

<li class="mb-2 flex min-w-0 items-center justify-between">
  <div class="flex min-w-0 flex-1 items-center gap-2 leading-8">
    <Checkbox
      id={checkboxId}
      checked={item.purchased}
      onCheckedChange={togglePurchased}
    />
    <button
      type="button"
      class="quantity-edit-target focus-visible:ring-ring flex min-w-0 flex-1 items-center gap-2 text-left focus-visible:ring-2 focus-visible:outline-none"
      class:line-through={item.purchased}
      onpointerdown={beginLongPress}
      onpointerup={endLongPress}
      onpointercancel={endLongPress}
      onpointerleave={endLongPress}
      oncontextmenu={event => {
        if (longPressTriggered) event.preventDefault()
      }}
      onclick={handleItemClick}
      aria-pressed={item.purchased}
      aria-label={`${item.text}${formatCartQuantity(item.quantity, formatQuantityUnit(item.quantityUnit)) ? `, ${formatCartQuantity(item.quantity, formatQuantityUnit(item.quantityUnit))}` : ''}`}
    >
      <span class="flex-1 truncate">{item.text}</span>
      {#if formatCartQuantity(item.quantity, formatQuantityUnit(item.quantityUnit))}
        <span class="shrink-0 text-sm text-slate-500">
          {formatCartQuantity(
            item.quantity,
            formatQuantityUnit(item.quantityUnit)
          )}
        </span>
      {/if}
    </button>
  </div>
  <div class="flex shrink-0 items-center gap-1">
    <Button
      variant="ghost"
      size="icon"
      class="text-slate-500 hover:bg-slate-100"
      onclick={openQuantityEditor}
      aria-label={`Edit quantity for ${item.text}`}
    >
      <Pencil class="size-4" />
    </Button>
    {#if isRare(item) && onEdit}
      <Button
        variant="ghost"
        size="icon"
        class="text-slate-500 hover:bg-slate-100"
        onclick={() => onEdit(itemId)}
        aria-label="Move item"
      >
        <ShoppingBasket class="size-4" />
      </Button>
    {/if}
    <Button
      variant="ghost"
      size="lg"
      class="px-4 text-slate-500 hover:bg-red-100"
      onclick={deleteCartItem}
      aria-label="Remove item"
    >
      <CircleX class="size-4" />
    </Button>
  </div>

  <Drawer.Root bind:open={quantityDrawerOpen}>
    <Drawer.Content>
      <div class="mx-auto mb-4 w-full max-w-sm">
        <Drawer.Header>
          <Drawer.Title>Quantity for {item.text}</Drawer.Title>
          <Drawer.Description>
            Choose an amount and unit for the active list.
          </Drawer.Description>
        </Drawer.Header>
        <div class="flex flex-col gap-4 p-4">
          <label class="flex flex-col gap-2 text-sm font-medium">
            Amount
            <Input
              type="number"
              step="any"
              bind:value={quantityDraft}
              onkeydown={(event: KeyboardEvent) => {
                if (event.key === 'Enter') saveQuantity()
              }}
            />
          </label>
          <label class="flex flex-col gap-2 text-sm font-medium">
            Unit
            <select
              bind:value={unitDraft}
              class="border-input bg-background h-10 rounded-md border px-3 text-sm"
            >
              {#each QUANTITY_UNITS as unit (unit.value)}
                <option value={unit.value}>{unit.label}</option>
              {/each}
            </select>
          </label>
          <div class="flex gap-2">
            <Button class="flex-1" onclick={saveQuantity}>Save</Button>
            <Button
              variant="ghost"
              onclick={() => {
                quantityDrawerOpen = false
              }}
            >
              Cancel
            </Button>
          </div>
        </div>
      </div>
    </Drawer.Content>
  </Drawer.Root>
</li>
