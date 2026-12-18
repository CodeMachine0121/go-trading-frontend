import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/**
 * DTO：熱度圖數字選單上的一項。
 *
 * `label` 認得的數字照語言說，認不得的就是成績單上的原名——
 * 交易服務的成績單多一個數字時，它不必等翻譯就選得到。
 */
export class ParameterSweepMetricOptionDto {
  constructor(
    public readonly key: string,
    public readonly label: LocalizedTextVo,
  ) {}
}
