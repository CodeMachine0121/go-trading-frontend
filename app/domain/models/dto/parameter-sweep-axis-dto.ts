import type { ParameterSweepField } from '~/domain/models/vo/parameter-sweep-field-vo'

/** 一軸的值怎麼寫：起點、終點、間距展開，或直接列出。 */
export type ParameterSweepAxisMode = 'range' | 'list'

/**
 * DTO：使用者填的一軸，原字串。
 *
 * 數字留字串是刻意的：它們是精確小數，而「起點不能大於終點」這一類拒絕
 * 要在驗證那一刻才說，不是在打字的那一刻。
 */
export class ParameterSweepAxisDto {
  constructor(
    public readonly field: ParameterSweepField,
    /** 掃策略腳本參數時是哪一個參數；其他欄位是空字串。 */
    public readonly strategyScriptParameterName: string,
    /** 交易策略的策略腳本參數屬於哪一個信號來源；其他情況是空字串。 */
    public readonly signalSourceLabel: string,
    public readonly mode: ParameterSweepAxisMode,
    public readonly from: string,
    public readonly to: string,
    public readonly step: string,
    /** 列出的值，以逗號或空白分開。 */
    public readonly values: string,
  ) {}
}
