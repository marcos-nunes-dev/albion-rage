import { describe, expect, it } from 'vitest'
import { consumableFamily, consumableUse } from '../src/util'

describe('consumables', () => {
  it('counts the drink, not the effects it sets off', () => {
    expect(consumableUse('POTION_TORNADO_P5')).toBe('potion')
    expect(consumableUse('POTION_TORNADO_EFFECT_P5')).toBeNull()
    expect(consumableUse('POTION_POISON_P1_SLOW')).toBeNull()
    expect(consumableUse('POTION_AOE_SLOW_P1_EFFECT')).toBeNull()
    expect(consumableUse('FOOD_BUFF_DMG_P8')).toBe('food')
    expect(consumableUse('MEAL_FISH_P3')).toBe('food')
    expect(consumableUse('MAINHAND_FIREBALL')).toBeNull()
  })
  it('knows the whole family, effects included', () => {
    expect(consumableFamily('POTION_TORNADO_EFFECT_P5')).toBe('potion')
    expect(consumableFamily('MEAL_FISH_P3')).toBe('food')
    expect(consumableFamily('PASSIVE_X')).toBeNull()
  })
})
