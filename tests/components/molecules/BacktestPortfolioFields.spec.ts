import { flushPromises, mount } from '@vue/test-utils'
import { describe, expect, it } from 'vitest'
import BacktestPortfolioFields from '~/components/molecules/BacktestPortfolioFields.vue'
import { BacktestPortfolioDto } from '~/domain/models/dto/backtest-portfolio-dto'
import { BacktestPortfolioOverviewDto } from '~/domain/models/dto/backtest-portfolio-overview-dto'
import { buildTradingSymbolApplication } from '../../fixtures/trading-symbol-application'

/** 標的清單是空的：正在挑的那一個因此不在清單上。 */
async function mountWithoutListedSymbols(symbol: string) {
  const wrapper = mount(BacktestPortfolioFields, {
    props: {
      symbol,
      'modelValue': new BacktestPortfolioDto(true, []),
      'onUpdate:modelValue': (portfolio: BacktestPortfolioDto) => wrapper.setProps({ modelValue: portfolio }),
      'overview': new BacktestPortfolioOverviewDto('0%', false, true),
      'tradingSymbolApplication': buildTradingSymbolApplication([]),
    },
  })
  await flushPromises()

  return wrapper
}

describe('BacktestPortfolioFields 標的清單是空的', () => {
  it('一個都沒挑著時沒有東西可以加，並說還沒加入任何標的', async () => {
    const wrapper = await mountWithoutListedSymbols('')

    expect(wrapper.get('[data-testid="portfolio-add-symbol-button"]').attributes('disabled')).toBeDefined()
    expect(wrapper.get('[data-testid="portfolio-weights-field"]').text()).toContain('還沒加入任何標的')
  })

  it('不在清單上的那一個照樣加得進來，市場留白給交易服務判斷', async () => {
    const wrapper = await mountWithoutListedSymbols('9999')
    await wrapper.get('[data-testid="portfolio-add-symbol-button"]').trigger('click')

    expect(wrapper.props('modelValue').holdings).toEqual([{ symbol: '9999', market: null, weightPercentage: '' }])
  })
})
