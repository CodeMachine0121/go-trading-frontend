import type { ParameterSweepAxis } from '~/domain/models/entities/parameter-sweep-axis'
import { ParameterSweepMatrixDomain } from '~/domain/models/domains/parameter-sweep-matrix-domain'

/**
 * Entity：矩陣裡的一格——這一格每一軸取的值、三段成績單（沒有的段是 `null`）、失敗的原因（沒失敗是空字串）。
 *
 * 成績單只留純量欄位，而且刻意不是一個列出每個欄位的型別：交易服務的成績單多一個數字，
 * 熱度圖就多一個可以選的數字，這一側不必跟著改。
 */
export class ParameterSweepCell {
  constructor(
    public readonly values: readonly string[],
    public readonly summary: Readonly<Record<string, number | string | null>> | null,
    public readonly inSampleSummary: Readonly<Record<string, number | string | null>> | null,
    public readonly validationSummary: Readonly<Record<string, number | string | null>> | null,
    public readonly failureReason: string,
  ) {}
}

/** Entity：一次完成的參數掃描交回來的矩陣，原樣。格子照列優先排：第一軸往下、第二軸往右。 */
export class ParameterSweepMatrix {
  constructor(
    public readonly axes: readonly ParameterSweepAxis[],
    public readonly cells: readonly ParameterSweepCell[],
  ) {}

  toDomain(): ParameterSweepMatrixDomain {
    return new ParameterSweepMatrixDomain(this)
  }
}
