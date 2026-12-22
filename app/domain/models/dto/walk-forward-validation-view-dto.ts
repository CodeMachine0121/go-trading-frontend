import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/**
 * DTO：滾動驗證結果表格的一列（一個窗格）。每一格都已經寫好。
 *
 * 沒有可選的旋鈕值、或這一格失敗時，`chosenValues` 寫的是原因（`isRemark`），其餘結果欄都是 `—`；
 * 兩段起訖照寫——它們說的是這是哪一個窗格。
 */
export class WalkForwardValidationWindowRowDto {
  constructor(
    public readonly windowNumber: number,
    public readonly tuningPeriod: string,
    public readonly validationPeriod: string,
    public readonly chosenValues: LocalizedTextVo,
    public readonly isRemark: boolean,
    public readonly tuningSelectionFigure: string,
    public readonly validationReturnRate: string,
    public readonly validationMaximumDrawdown: string,
    public readonly validationWinRate: string,
    public readonly validationPositionOpenCount: string,
    /** 驗證段報酬率是負的：用虧損的顏色。 */
    public readonly validationReturnIsLoss: boolean,
  ) {}
}

/**
 * DTO：點開一次完成的滾動驗證看到的——兩張摘要卡（滾動驗證效率、驗證段合計報酬率）與每窗格一列的表格。
 *
 * 畫面不算任何數字：效率、合計都是交易服務給的，這裡只是寫好。
 * 效率算不出來時 `efficiency` 是「無法計算」，`efficiencyNote` 說為什麼。
 */
export class WalkForwardValidationViewDto {
  constructor(
    public readonly efficiency: LocalizedTextVo,
    public readonly efficiencyNote: LocalizedTextVo | null,
    public readonly combinedValidationReturnRate: string,
    public readonly combinedValidationReturnIsLoss: boolean,
    /** 調參段選優數字那一欄看的是哪一個數字。 */
    public readonly selectionMetricLabel: LocalizedTextVo,
    public readonly rows: readonly WalkForwardValidationWindowRowDto[],
  ) {}
}
