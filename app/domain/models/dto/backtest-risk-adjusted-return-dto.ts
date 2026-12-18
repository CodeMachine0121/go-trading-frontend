import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/**
 * DTO：成績單上的風險調整後報酬三格，已經寫成畫面上的字。不適用的那幾格就寫「不適用」。
 */
export class BacktestRiskAdjustedReturnDto {
  constructor(
    public readonly sharpeRatio: LocalizedTextVo,
    public readonly sortinoRatio: LocalizedTextVo,
    public readonly calmarRatio: LocalizedTextVo,
  ) {}
}
