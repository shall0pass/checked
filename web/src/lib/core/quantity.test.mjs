import assert from 'node:assert/strict'
import test from 'node:test'
import {
  DEFAULT_QUANTITY_UNIT,
  addItemToActiveList,
  formatCartQuantity,
  getRememberedQuantityUnit,
  normalizeItemName,
  rememberItemQuantityUnit,
  setCartItemQuantity,
  setCartItemQuantityUnit
} from './quantity.ts'

function notebook(item) {
  return {
    items: { milk: item },
    globalOrder: ['milk'],
    specials: { lists: {}, order: [] }
  }
}

test('default quantity is hidden and modified quantities are formatted', () => {
  assert.equal(formatCartQuantity(undefined, DEFAULT_QUANTITY_UNIT), '')
  assert.equal(formatCartQuantity(1, 'box'), '1 box')
  assert.equal(formatCartQuantity(2, 'box'), '2 boxes')
  assert.equal(formatCartQuantity(2, 'gallon'), '2 gallons')
  assert.equal(formatCartQuantity(2, 'ounce'), '2 oz')
})

test('quantity edits are active-list-only and default quantity removes override', () => {
  const doc = notebook({
    kind: 'staple',
    text: 'Milk',
    inCart: true,
    purchased: false
  })
  setCartItemQuantity(doc, 'milk', 2.5)
  assert.equal(doc.items.milk.quantity, 2.5)

  setCartItemQuantity(doc, 'milk', 1)
  assert.equal('quantity' in doc.items.milk, false)
  assert.throws(() => setCartItemQuantity(doc, 'milk', 0), RangeError)

  doc.items.milk.inCart = false
  assert.throws(() => setCartItemQuantity(doc, 'milk', 2), /active list/)
})

test('unit preference survives item deletion and is available when re-adding by name', () => {
  const item = {
    kind: 'rare',
    text: '  MILK  ',
    inCart: true,
    purchased: false,
    quantityUnit: 'gallon'
  }
  const doc = notebook(item)
  rememberItemQuantityUnit(doc, item)
  delete doc.items.milk

  assert.equal(normalizeItemName(' Milk  '), 'milk')
  assert.equal(getRememberedQuantityUnit(doc, 'milk'), 'gallon')
  assert.equal(getRememberedQuantityUnit(doc, 'bread'), DEFAULT_QUANTITY_UNIT)
})

test('editing a cart unit persists it as the item and name preference', () => {
  const doc = notebook({
    kind: 'staple',
    text: 'Milk',
    inCart: true,
    purchased: false
  })
  setCartItemQuantityUnit(doc, 'milk', 'gallon')

  assert.equal(doc.items.milk.quantityUnit, 'gallon')
  assert.equal(getRememberedQuantityUnit(doc, '  MILK  '), 'gallon')
})

test('re-adding an item resets its active-list quantity but retains its unit', () => {
  const doc = notebook({
    kind: 'rare',
    text: 'Milk',
    inCart: true,
    purchased: false,
    quantity: 3,
    quantityUnit: 'gallon'
  })

  doc.items.milk.inCart = false
  addItemToActiveList(doc.items.milk)

  assert.equal(doc.items.milk.quantity, undefined)
  assert.equal(doc.items.milk.quantityUnit, 'gallon')
})

test('selecting the default unit clears a saved preference', () => {
  const doc = notebook({
    kind: 'staple',
    text: 'Milk',
    inCart: true,
    purchased: false,
    quantityUnit: 'box'
  })
  setCartItemQuantityUnit(doc, 'milk', DEFAULT_QUANTITY_UNIT)

  assert.equal(doc.items.milk.quantityUnit, undefined)
  assert.equal(getRememberedQuantityUnit(doc, 'Milk'), DEFAULT_QUANTITY_UNIT)
  assert.equal(doc.quantityUnitPreferences, undefined)
})

test('legacy items without quantity fields use defaults', () => {
  const doc = notebook({
    kind: 'staple',
    text: 'Milk',
    inCart: true,
    purchased: false
  })
  assert.equal(
    formatCartQuantity(doc.items.milk.quantity, DEFAULT_QUANTITY_UNIT),
    ''
  )
  assert.equal(getRememberedQuantityUnit(doc, 'Milk'), DEFAULT_QUANTITY_UNIT)
})

test('special-list items cannot be assigned active-list quantities', () => {
  const doc = notebook({
    kind: 'inList',
    text: 'Sunscreen',
    specialId: 'trip',
    inCart: false,
    purchased: false
  })
  assert.throws(() => setCartItemQuantity(doc, 'milk', 2), /active list/)
})
