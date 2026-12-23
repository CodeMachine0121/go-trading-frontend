import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import Decimal from 'decimal.js'
import DcaOrderTable from '~/components/molecules/DcaOrderTable.vue'
import { buildDcaOrder, buildDcaReport } from '../../fixtures/backtest-dca-report'
import { buildTimeZone } from '../../fixtures/time-zone'

describe('DcaOrderTable', () => {
  it.each([
    { showSymbol: true, firstCell: '2330', cellCount: 10 },
    { showSymbol: false, firstCell: '2026-01-05 01:00', cellCount: 9 },
  ])('要不要說是哪個標的（$showSymbol）由外面決定', ({ showSymbol, firstCell, cellCount }) => {
    const { orders } = buildDcaReport({ orders: [buildDcaOrder('signal', '2330')] }).toDomain().toDto(new Decimal(1))
    const wrapper = mount(DcaOrderTable, { props: { orders, timeZone: buildTimeZone(), showSymbol } })
    const cells = wrapper.get('[data-testid="dca-order-row"]').findAll('td')

    expect(cells[0]!.text()).toContain(firstCell)
    expect(cells).toHaveLength(cellCount)
    expect(wrapper.findAll('th')).toHaveLength(cellCount)
  })
})
