import type { ParameterSweepCell, ParameterSweepMatrix } from '~/domain/models/entities/parameter-sweep-matrix'
import type { ParameterSweepSegment } from '~/domain/models/dto/parameter-sweep-matrix-dto'
import { ParameterSweepMatrixDto, ParameterSweepSegmentDto } from '~/domain/models/dto/parameter-sweep-matrix-dto'
import { ParameterSweepMetricOptionDto } from '~/domain/models/dto/parameter-sweep-metric-option-dto'
import { ParameterSweepHeatmapCellDto, ParameterSweepHeatmapDto } from '~/domain/models/dto/parameter-sweep-heatmap-dto'
import { ParameterSweepMetricValueDomain } from '~/domain/models/domains/parameter-sweep-metric-value-domain'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { UntranslatedTextVo } from '~/domain/models/vo/untranslated-text-vo'

/** 一打開熱度圖時看的數字。成績單沒有它（理論上不會）就看第一個。 */
const DEFAULT_METRIC_KEY = 'totalReturnRate'

/**
 * 成績單上認得的那幾個數字叫什麼——只是顯示用。不在這裡的（交易服務日後多出來的）照寫原名，
 * 照樣選得到。
 */
const METRIC_LABELS: Readonly<Record<string, LocalizedTextVo>> = {
  initialCapital: new LocalizedTextVo('一開始有多少錢', 'Initial capital'),
  finalEquity: new LocalizedTextVo('最後剩多少', 'Final equity'),
  totalReturnRate: new LocalizedTextVo('總報酬率', 'Total return'),
  maximumDrawdown: new LocalizedTextVo('最大回撤', 'Max drawdown'),
  winRate: new LocalizedTextVo('勝率', 'Win rate'),
  positionOpenCount: new LocalizedTextVo('開倉次數', 'Positions opened'),
  conflictedCandleCount: new LocalizedTextVo('規則打架的棒數', 'Candles with conflicting rules'),
  stopLossExitCount: new LocalizedTextVo('止損出場', 'Stop-loss exits'),
  takeProfitExitCount: new LocalizedTextVo('止盈出場', 'Take-profit exits'),
  totalTransactionCost: new LocalizedTextVo('交易成本', 'Transaction costs'),
  profitFactor: new LocalizedTextVo('獲利因子', 'Profit factor'),
  expectancy: new LocalizedTextVo('每筆期望值', 'Expectancy per trade'),
  averageHoldingSeconds: new LocalizedTextVo('平均持倉秒數', 'Average holding seconds'),
  maximumConsecutiveLossCount: new LocalizedTextVo('最大連續虧損', 'Max consecutive losses'),
  costToGrossProfitRatio: new LocalizedTextVo('成本佔毛利', 'Costs to gross profit'),
  liquidationExitCount: new LocalizedTextVo('強平出場', 'Liquidation exits'),
  totalFundingFee: new LocalizedTextVo('資金費用', 'Funding fees'),
  longTradeCount: new LocalizedTextVo('做多筆數', 'Long trades'),
  longWinRate: new LocalizedTextVo('做多勝率', 'Long win rate'),
  shortTradeCount: new LocalizedTextVo('做空筆數', 'Short trades'),
  shortWinRate: new LocalizedTextVo('做空勝率', 'Short win rate'),
  blockedOpeningCount: new LocalizedTextVo('被交易規則擋下的開倉', 'Openings blocked by trading rules'),
}

/**
 * Domain Model：一次參數掃描的矩陣畫成熱度圖。
 *
 * 它不認得任何一個成績單數字：可以選的數字是每一格成績單純量欄位的聯集（依出現順序），
 * 底色是同一張圖內從最小到最大的線性深淺——失敗的格子不算，全部一樣時全部最淺。
 * 不標最佳、不圈區域：它只把數字攤開，判斷留給看的人。
 */
export class ParameterSweepMatrixDomain {
  constructor(private readonly matrix: ParameterSweepMatrix) {}

  /** 有驗證起點時分調參段與驗證段（調參段在前、是預設）；沒有時只有整段。 */
  segmentOptions(): ParameterSweepSegment[] {
    return this.matrix.cells.some(cell => cell.inSampleSummary !== null)
      ? ['inSample', 'validation']
      : ['whole']
  }

  metricOptions(segment: ParameterSweepSegment): ParameterSweepMetricOptionDto[] {
    const keys = new Set(this.matrix.cells.flatMap(cell => Object.keys(this.summaryOf(cell, segment) ?? {})))

    return [...keys].map(key => new ParameterSweepMetricOptionDto(key, METRIC_LABELS[key] ?? new UntranslatedTextVo(key)))
  }

  toHeatmapDto(segment: ParameterSweepSegment, metric: ParameterSweepMetricOptionDto): ParameterSweepHeatmapDto {
    const [firstAxis, secondAxis] = this.matrix.axes
    const columnAxis = secondAxis ?? firstAxis!
    const rowCount = secondAxis === undefined ? 1 : firstAxis!.values.length

    const readings = this.matrix.cells.map((cell) => {
      const summary = this.summaryOf(cell, segment)

      return {
        failureReason: cell.failureReason === '' ? null : cell.failureReason,
        value: new ParameterSweepMetricValueDomain(metric.key, summary?.[metric.key] ?? null),
      }
    })
    // 失敗的格子沒有成績單，所以也沒有大小：深淺自然只依其他格計算。
    const magnitudes = readings
      .map(reading => reading.value.magnitude)
      .filter(magnitude => magnitude !== null)
    const lowest = Math.min(...magnitudes)
    const spread = Math.max(...magnitudes) - lowest

    const cells = readings.map(reading => reading.failureReason !== null
      ? new ParameterSweepHeatmapCellDto('', null, reading.failureReason)
      : new ParameterSweepHeatmapCellDto(
          reading.value.text(),
          reading.value.magnitude === null ? null : spread === 0 ? 0 : (reading.value.magnitude - lowest) / spread,
          null))
    const columnCount = columnAxis.values.length

    return new ParameterSweepHeatmapDto(
      metric,
      secondAxis === undefined ? null : firstAxis!.toFieldDomain().label(),
      columnAxis.toFieldDomain().label(),
      secondAxis === undefined ? [] : firstAxis!.values,
      columnAxis.values,
      Array.from({ length: rowCount }, (_, row) => cells.slice(row * columnCount, (row + 1) * columnCount)),
    )
  }

  toDto(): ParameterSweepMatrixDto {
    return new ParameterSweepMatrixDto(this.segmentOptions().map((segment) => {
      // 每一格都失敗時沒有任何數字可選，但仍然畫一張——每一格寫著失敗與原因。
      const found = this.metricOptions(segment)
      const options = found.length > 0 ? found : [new ParameterSweepMetricOptionDto('', new UntranslatedTextVo(''))]

      return new ParameterSweepSegmentDto(
        segment,
        options.some(option => option.key === DEFAULT_METRIC_KEY) ? DEFAULT_METRIC_KEY : options[0]!.key,
        options.map(option => this.toHeatmapDto(segment, option)))
    }))
  }

  /** 一格在這一段的成績單。 */
  private summaryOf(cell: ParameterSweepCell, segment: ParameterSweepSegment) {
    if (segment === 'inSample') {
      return cell.inSampleSummary
    }

    return segment === 'validation' ? cell.validationSummary : cell.summary
  }
}
