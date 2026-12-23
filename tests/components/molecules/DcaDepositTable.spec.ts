import { mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import Decimal from 'decimal.js'
import DcaDepositTable from '~/components/molecules/DcaDepositTable.vue'
import { buildDcaDeposit, buildDcaReport } from '../../fixtures/backtest-dca-report'
import { buildTimeZone } from '../../fixtures/time-zone'

describe('DcaDepositTable', () => {
  it.each([
    { showSymbol: true, firstCell: '2330', cellCount: 6 },
    { showSymbol: false, firstCell: '2026-01-02 01:00', cellCount: 5 },
  ])('要不要說是哪個標的（$showSymbol）由外面決定', ({ showSymbol, firstCell, cellCount }) => {
    const { deposits } = buildDcaReport({ deposits: [buildDcaDeposit('2330')] }).toDomain().toDto(new Decimal(1))
    const wrapper = mount(DcaDepositTable, { props: { deposits, timeZone: buildTimeZone(), showSymbol } })
    const cells = wrapper.get('[data-testid="dca-deposit-row"]').findAll('td')

    expect(cells[0]!.text()).toContain(firstCell)
    expect(cells).toHaveLength(cellCount)
    expect(wrapper.findAll('th')).toHaveLength(cellCount)
  })
})
