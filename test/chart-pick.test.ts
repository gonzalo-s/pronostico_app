import { describe, expect, it } from 'vitest'
import { nearestIndex, pointerFraction } from '@/lib/chartPick'

const rect = { left: 100, top: 50, width: 340, height: 200 }

describe('pointerFraction', () => {
  it('sin girar usa la posición horizontal dentro del gráfico', () => {
    expect(pointerFraction({ clientX: 100, clientY: 0 }, rect, false)).toBe(0)
    expect(pointerFraction({ clientX: 270, clientY: 0 }, rect, false)).toBe(0.5)
    expect(pointerFraction({ clientX: 440, clientY: 0 }, rect, false)).toBe(1)
  })

  it('girado 90° usa la posición vertical: arriba es el comienzo del eje X', () => {
    expect(pointerFraction({ clientX: 0, clientY: 50 }, rect, true)).toBe(0)
    expect(pointerFraction({ clientX: 0, clientY: 150 }, rect, true)).toBe(0.5)
    expect(pointerFraction({ clientX: 0, clientY: 250 }, rect, true)).toBe(1)
  })

  it('limita el resultado entre 0 y 1 y tolera un tamaño 0', () => {
    expect(pointerFraction({ clientX: 0, clientY: 0 }, rect, false)).toBe(0)
    expect(pointerFraction({ clientX: 999, clientY: 0 }, rect, false)).toBe(1)
    expect(pointerFraction({ clientX: 5, clientY: 0 }, { left: 0, top: 0, width: 0, height: 0 }, false)).toBe(0)
  })
})

describe('nearestIndex', () => {
  it('devuelve el punto más cercano a x', () => {
    expect(nearestIndex([10, 50, 90], 60)).toBe(1)
    expect(nearestIndex([10, 50, 90], 89)).toBe(2)
    expect(nearestIndex([10, 50, 90], -5)).toBe(0)
  })

  it('sin puntos devuelve null', () => {
    expect(nearestIndex([], 10)).toBeNull()
  })
})
