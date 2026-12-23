<script setup lang="ts">
import { useI18n } from 'vue-i18n'
import AppButton from '~/components/atoms/AppButton.vue'
import AppInput from '~/components/atoms/AppInput.vue'
import FormField from '~/components/molecules/FormField.vue'
import SymbolField from '~/components/molecules/SymbolField.vue'
import type { TradingSymbolApplication } from '~/application/trading-symbol-application'
import { BacktestPortfolioDto } from '~/domain/models/dto/backtest-portfolio-dto'
import { BacktestPortfolioHoldingDto } from '~/domain/models/dto/backtest-portfolio-holding-dto'
import type { BacktestPortfolioOverviewDto } from '~/domain/models/dto/backtest-portfolio-overview-dto'
import type { TradingSymbolDto } from '~/domain/models/dto/trading-symbol-dto'

// 分子：投資組合要問的那幾格——挑一個、加進來，再替每一個填權重。
//
// 權重合不合、還放不放得下，都由外面告訴它。
const { tradingSymbolApplication, overview, symbolsError = null, weightsError = null } = defineProps<{
  tradingSymbolApplication: TradingSymbolApplication
  overview: BacktestPortfolioOverviewDto
  symbolsError?: string | null
  weightsError?: string | null
}>()

const emit = defineEmits<{ splitEqually: [] }>()

const portfolio = defineModel<BacktestPortfolioDto>({ required: true })
/** 正在挑、還沒加進來的那一個。 */
const symbol = defineModel<string>('symbol', { required: true })

/** 正在挑的那一個的完整樣子；它屬於哪個市場只有標的清單知道。 */
const selectedTradingSymbol = shallowRef<TradingSymbolDto | null>(null)

const { t } = useI18n()

function replaceHoldings(holdings: readonly BacktestPortfolioHoldingDto[]) {
  portfolio.value = new BacktestPortfolioDto(portfolio.value.enabled, holdings)
}
</script>

<template>
  <div
    class="backtest-portfolio-fields"
    data-testid="backtest-portfolio-fields"
  >
    <div class="backtest-portfolio-fields__picker">
      <SymbolField
        v-model="symbol"
        :trading-symbol-application="tradingSymbolApplication"
        :error-message="symbolsError"
        @selected="selectedTradingSymbol = $event"
      />
      <AppButton
        type="button"
        variant="secondary"
        size="small"
        :disabled="!overview.canAddSymbol
          || symbol === ''
          || portfolio.holdings.some(holding => holding.symbol === symbol)"
        data-testid="portfolio-add-symbol-button"
        @click="replaceHoldings([
          ...portfolio.holdings,
          new BacktestPortfolioHoldingDto(symbol, selectedTradingSymbol?.market.value ?? null, ''),
        ])"
      >
        {{ t('backtest.portfolio.addSymbol') }}
      </AppButton>
    </div>

    <FormField
      grouped
      :label="t('backtest.portfolio.weights')"
      :hint="portfolio.holdings.length === 0 ? t('backtest.portfolio.noSymbols') : undefined"
      :error-message="weightsError"
      data-testid="portfolio-weights-field"
    >
      <ul
        v-if="portfolio.holdings.length > 0"
        class="backtest-portfolio-fields__holdings"
      >
        <li
          v-for="(holding, index) in portfolio.holdings"
          :key="holding.symbol"
          class="backtest-portfolio-fields__holding"
          data-testid="portfolio-holding-row"
        >
          <span class="backtest-portfolio-fields__symbol">{{ holding.symbol }}</span>
          <span class="backtest-portfolio-fields__weight">
            <!-- 數字輸入框交出來的是數字，所以一律收成字串再交出去。 -->
            <AppInput
              :model-value="holding.weightPercentage"
              type="number"
              step="any"
              inputmode="decimal"
              :invalid="Boolean(weightsError)"
              :aria-label="t('backtest.portfolio.weightOf', { symbol: holding.symbol })"
              data-testid="portfolio-weight-input"
              @update:model-value="replaceHoldings(portfolio.holdings.with(
                index, new BacktestPortfolioHoldingDto(holding.symbol, holding.market, String($event))))"
            />
            %
          </span>
          <AppButton
            type="button"
            variant="ghost"
            size="small"
            :aria-label="t('backtest.portfolio.removeSymbol', { symbol: holding.symbol })"
            data-testid="portfolio-remove-symbol-button"
            @click="replaceHoldings(portfolio.holdings.toSpliced(index, 1))"
          >
            {{ t('backtest.portfolio.remove') }}
          </AppButton>
        </li>
      </ul>
      <div
        v-if="portfolio.holdings.length > 0"
        class="backtest-portfolio-fields__footer"
      >
        <span
          class="backtest-portfolio-fields__total"
          :class="{ 'backtest-portfolio-fields__total--unbalanced': !overview.weightsAreBalanced }"
          data-testid="portfolio-total-weight"
        >
          {{ t('backtest.portfolio.totalWeight', { total: overview.totalWeightText }) }}
        </span>
        <AppButton
          type="button"
          variant="ghost"
          size="small"
          data-testid="portfolio-split-equally-button"
          @click="emit('splitEqually')"
        >
          {{ t('backtest.portfolio.splitEqually') }}
        </AppButton>
      </div>
    </FormField>

    <p
      class="backtest-portfolio-fields__note"
      data-testid="portfolio-amounts-note"
    >
      {{ t('backtest.portfolio.amountsNote') }}
    </p>
  </div>
</template>

<style scoped lang="scss">
.backtest-portfolio-fields {
  display: grid;
  grid-template-columns: repeat(auto-fit, minmax(16rem, 1fr));
  align-items: start;
  gap: spacing('xs') spacing('sm');

  &__picker {
    display: flex;
    flex-direction: column;
    align-items: start;
    gap: spacing('2xs');
    min-width: 0;
  }

  &__holdings {
    display: flex;
    flex-direction: column;
    gap: spacing('2xs');
    margin: 0;
    padding: 0;
    list-style: none;
  }

  &__holding {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    gap: spacing('xs');
  }

  &__symbol {
    flex: 0 0 6rem;
    color: color('text-strong');
    font-size: font-size('sm');

    @include numeric;
  }

  &__weight {
    display: inline-flex;
    flex: 0 1 7rem;
    align-items: center;
    gap: spacing('3xs');
    min-width: 0;
    color: color('text-muted');
    font-size: font-size('sm');
  }

  &__footer {
    display: flex;
    flex-wrap: wrap;
    align-items: center;
    justify-content: space-between;
    gap: spacing('xs');
  }

  &__total {
    color: color('text-muted');
    font-size: font-size('xs');

    @include numeric;

    &--unbalanced {
      color: color('warning');
    }
  }

  // 這句話佔滿整列：擠在一格裡會被折成一疊，沒有人會讀。
  &__note {
    grid-column: 1 / -1;
    margin: 0;
    color: color('text-faint');
    font-size: font-size('2xs');
  }
}
</style>
