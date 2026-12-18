import type { BacktestRiskAdjustedReturn } from '~/domain/models/entities/backtest'
import { BacktestRiskAdjustedReturnDto } from '~/domain/models/dto/backtest-risk-adjusted-return-dto'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { UntranslatedTextVo } from '~/domain/models/vo/untranslated-text-vo'

const NOT_APPLICABLE = new LocalizedTextVo('不適用', 'N/A')

const RATIO_FRACTION_DIGITS = 2

/**
 * Domain Model：風險調整後報酬三格在成績單上怎麼寫。
 *
 * 只寫交易服務算好的數字，不從資金曲線自己算——網頁拿到的曲線是抽樣過的。
 * 負值照寫負號、零寫 0.00：零是一個真的數字，不是不適用。
 */
export class BacktestRiskAdjustedReturnDomain {
  constructor(private readonly riskAdjustedReturn: BacktestRiskAdjustedReturn) {}

  toDto(): BacktestRiskAdjustedReturnDto {
    const { sharpeRatio, sortinoRatio, calmarRatio } = this.riskAdjustedReturn

    return new BacktestRiskAdjustedReturnDto(
      sharpeRatio === null ? NOT_APPLICABLE : new UntranslatedTextVo(sharpeRatio.toFixed(RATIO_FRACTION_DIGITS)),
      sortinoRatio === null ? NOT_APPLICABLE : new UntranslatedTextVo(sortinoRatio.toFixed(RATIO_FRACTION_DIGITS)),
      calmarRatio === null ? NOT_APPLICABLE : new UntranslatedTextVo(calmarRatio.toFixed(RATIO_FRACTION_DIGITS)),
    )
  }
}
