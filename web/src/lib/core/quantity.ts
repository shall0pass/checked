import type { Item, Notebook, QuantityUnit } from './types'

export const DEFAULT_QUANTITY_UNIT: QuantityUnit = 'each'

export const QUANTITY_UNITS: { value: QuantityUnit; label: string }[] = [
  { value: 'each', label: 'Each' },
  { value: 'box', label: 'Box' },
  { value: 'bag', label: 'Bag' },
  { value: 'bottle', label: 'Bottle' },
  { value: 'can', label: 'Can' },
  { value: 'pack', label: 'Pack' },
  { value: 'gallon', label: 'Gallon' },
  { value: 'fluid-ounce', label: 'Fluid ounce (fl oz)' },
  { value: 'ounce', label: 'Ounce (oz)' },
  { value: 'pound', label: 'Pound (lb)' },
  { value: 'kilogram', label: 'Kilogram (kg)' },
  { value: 'liter', label: 'Liter (L)' },
  { value: 'milliliter', label: 'Milliliter (mL)' }
]

const UNIT_FORMS: Record<QuantityUnit, [string, string]> = {
  'each': ['each', 'each'],
  'box': ['box', 'boxes'],
  'bag': ['bag', 'bags'],
  'bottle': ['bottle', 'bottles'],
  'can': ['can', 'cans'],
  'pack': ['pack', 'packs'],
  'gallon': ['gallon', 'gallons'],
  'fluid-ounce': ['fl oz', 'fl oz'],
  'ounce': ['oz', 'oz'],
  'pound': ['lb', 'lb'],
  'kilogram': ['kg', 'kg'],
  'liter': ['L', 'L'],
  'milliliter': ['mL', 'mL']
}

export function normalizeItemName(name: string): string {
  return name.normalize('NFKC').trim().toLowerCase().replace(/\s+/g, ' ')
}

export function isQuantityUnit(value: unknown): value is QuantityUnit {
  return QUANTITY_UNITS.some(unit => unit.value === value)
}

export function getRememberedQuantityUnit(
  doc: Notebook,
  itemName: string
): QuantityUnit {
  const saved = doc.quantityUnitPreferences?.[normalizeItemName(itemName)]
  return isQuantityUnit(saved) ? saved : DEFAULT_QUANTITY_UNIT
}

export function rememberItemQuantityUnit(doc: Notebook, item: Item) {
  if (
    !isQuantityUnit(item.quantityUnit) ||
    item.quantityUnit === DEFAULT_QUANTITY_UNIT
  ) {
    return
  }

  const preferences = (doc.quantityUnitPreferences ??= {})
  preferences[normalizeItemName(item.text)] = item.quantityUnit
}

export function setCartItemQuantity(
  doc: Notebook,
  itemId: string,
  quantity: number
) {
  const item = doc.items[itemId]
  if (!item || !item.inCart) {
    throw new Error('Can only set a quantity for an item on the active list')
  }
  if (!Number.isFinite(quantity) || quantity <= 0) {
    throw new RangeError('Quantity must be a positive number')
  }

  if (quantity === 1) {
    delete item.quantity
  } else {
    item.quantity = quantity
  }
}

export function setCartItemQuantityUnit(
  doc: Notebook,
  itemId: string,
  unit: QuantityUnit
) {
  const item = doc.items[itemId]
  if (!item || !item.inCart) {
    throw new Error('Can only set a unit for an item on the active list')
  }
  if (!isQuantityUnit(unit)) {
    throw new TypeError('Unknown quantity unit')
  }

  const name = normalizeItemName(item.text)
  const preferences = (doc.quantityUnitPreferences ??= {})
  if (unit === DEFAULT_QUANTITY_UNIT) {
    delete item.quantityUnit
    delete preferences[name]
    if (Object.keys(preferences).length === 0) {
      delete doc.quantityUnitPreferences
    }
    return
  }

  item.quantityUnit = unit
  preferences[name] = unit
}

export function resetCartItemQuantity(item: Item) {
  delete item.quantity
}

export function addItemToActiveList(item: Item) {
  if (!item.inCart) resetCartItemQuantity(item)
  item.inCart = true
}

export function formatCartQuantity(
  quantity: number | undefined,
  unit: QuantityUnit
): string {
  const amount = quantity ?? 1
  if (amount === 1 && unit === DEFAULT_QUANTITY_UNIT) return ''

  const [singular, plural] = UNIT_FORMS[unit]
  return `${amount} ${amount === 1 ? singular : plural}`
}

export function formatQuantityUnit(value: unknown): QuantityUnit {
  return isQuantityUnit(value) ? value : DEFAULT_QUANTITY_UNIT
}
