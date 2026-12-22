import type { WalkForwardValidationResult } from '~/domain/models/entities/walk-forward-validation-result'
import { WalkForwardValidationViewDto, WalkForwardValidationWindowRowDto } from '~/domain/models/dto/walk-forward-validation-view-dto'
import { ParameterSweepMetricValueDomain } from '~/domain/models/domains/parameter-sweep-metric-value-domain'
import { WalkForwardEfficiencyDomain } from '~/domain/models/domains/walk-forward-efficiency-domain'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { UntranslatedTextVo } from '~/domain/models/vo/untranslated-text-vo'

/** 沒有數字的那一格寫什麼——與熱度圖同一個字。 */
const NO_VALUE_TEXT = '—'

/** 選優指標叫什麼，與表單上那個下拉選單同一個說法。認不得的（較新的交易服務）原名照寫。 */
const SELECTION_METRIC_LABELS: Readonly<Record<string, LocalizedTextVo>> = {
  totalReturnRate: new LocalizedTextVo('總報酬率', 'Total return'),
  maximumDrawdown: new LocalizedTextVo('最大回撤', 'Max drawdown'),
  winRate: new LocalizedTextVo('勝率', 'Win rate'),
}

/** 挑中的值：軸名與值之間一個空白，軸與軸之間一個頓號。 */
const AXIS_VALUE_SEPARATOR = new LocalizedTextVo(' ', ' ')
const AXIS_SEPARATOR = new LocalizedTextVo('、', ', ')

/**
 * Domain Model：一次完成的滾動驗證畫成兩張摘要卡與每窗格一列的表格。
 *
 * 它不算任何數字：效率與合計都是交易服務給的，每一格的數字照熱度圖同一套寫法。
 * 它只判斷三件事——效率算不出來時說哪一個原因、哪一列沒有結果、哪一個報酬率是虧的。
 */
export class WalkForwardValidationResultDomain {
  constructor(private readonly result: WalkForwardValidationResult) {}

  toViewDto(): WalkForwardValidationViewDto {
    const efficiency = new WalkForwardEfficiencyDomain(this.result.walkForwardEfficiency)
    // 計入效率的窗格：挑到了一格，驗證段也跑出了成績單。有計入的卻算不出來，就是調參段平均沒賺。
    const countsAWindow = this.result.windows.some(
      window => window.chosenValues.length > 0 && window.validationSummary !== null)
    const efficiencyNote = efficiency.isComputed
      ? null
      : countsAWindow
        ? new LocalizedTextVo('調參段平均沒賺', 'The tuning stretches made no money on average')
        : new LocalizedTextVo('沒有可計入的窗格', 'No window could be counted')
    const combined = new ParameterSweepMetricValueDomain('totalReturnRate', this.result.combinedValidationReturnRate)
    const dayOf = (instant: Date): string => instant.toISOString().slice(0, 10)

    const rows = this.result.windows.map((window, index) => {
      const tuningPeriod = `${dayOf(window.tuningStartTime)} – ${dayOf(window.tuningEndTime)}`
      const validationPeriod = `${dayOf(window.validationStartTime)} – ${dayOf(window.validationEndTime)}`

      // 這一列沒有結果：失敗的原話優先（它說得最具體），其次是沒有可選的旋鈕值。
      const remark = window.failureReason !== ''
        ? new UntranslatedTextVo(window.failureReason)
        : window.noSelectableValues
          ? new LocalizedTextVo('沒有可選的旋鈕值', 'No selectable knob values')
          : null
      if (remark !== null) {
        return new WalkForwardValidationWindowRowDto(
          index + 1, tuningPeriod, validationPeriod, remark, true,
          NO_VALUE_TEXT, NO_VALUE_TEXT, NO_VALUE_TEXT, NO_VALUE_TEXT, NO_VALUE_TEXT, false)
      }

      const validationValueOf = (key: string) =>
        new ParameterSweepMetricValueDomain(key, window.validationSummary?.[key] ?? null)
      const validationReturn = validationValueOf('totalReturnRate')

      return new WalkForwardValidationWindowRowDto(
        index + 1,
        tuningPeriod,
        validationPeriod,
        AXIS_SEPARATOR.join(window.chosenValues.map((value, axisIndex) => AXIS_VALUE_SEPARATOR.join([
          this.result.axes[axisIndex]!.toFieldDomain().label(), new UntranslatedTextVo(value)]))),
        false,
        new ParameterSweepMetricValueDomain(this.result.selectionMetric, window.tuningSelectionFigure).text(),
        validationReturn.text(),
        validationValueOf('maximumDrawdown').text(),
        validationValueOf('winRate').text(),
        validationValueOf('positionOpenCount').text(),
        validationReturn.magnitude !== null && validationReturn.magnitude < 0,
      )
    })

    return new WalkForwardValidationViewDto(
      efficiency.text(),
      efficiencyNote,
      combined.text(),
      combined.magnitude !== null && combined.magnitude < 0,
      SELECTION_METRIC_LABELS[this.result.selectionMetric] ?? new UntranslatedTextVo(this.result.selectionMetric),
      rows,
    )
  }
}
