import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import type { ParameterSweepMetricOptionDto } from '~/domain/models/dto/parameter-sweep-metric-option-dto'

/**
 * DTO：熱度圖的一格。
 *
 * `intensity` 是底色深淺（0 最淺、1 最深）；失敗或沒有數字的格子是 `null`，不上色。
 * `failureReason` 不是 `null` 就是失敗的那一格。
 */
export class ParameterSweepHeatmapCellDto {
  constructor(
    public readonly text: string,
    public readonly intensity: number | null,
    public readonly failureReason: string | null,
  ) {}
}

/** DTO：一段、一個數字的熱度圖。只掃一軸時只有一列，沒有列的軸名與列名。 */
export class ParameterSweepHeatmapDto {
  constructor(
    public readonly metric: ParameterSweepMetricOptionDto,
    public readonly rowAxisLabel: LocalizedTextVo | null,
    public readonly columnAxisLabel: LocalizedTextVo,
    public readonly rowLabels: readonly string[],
    public readonly columnLabels: readonly string[],
    public readonly rows: readonly (readonly ParameterSweepHeatmapCellDto[])[],
  ) {}
}
