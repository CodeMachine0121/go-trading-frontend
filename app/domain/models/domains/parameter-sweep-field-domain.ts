import type { ParameterSweepField } from '~/domain/models/vo/parameter-sweep-field-vo'
import { PARAMETER_SWEEP_FIELDS } from '~/domain/models/vo/parameter-sweep-field-vo'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { UntranslatedTextVo } from '~/domain/models/vo/untranslated-text-vo'

/** 條件欄位的名字與回測表單上那一格同一個說法，使用者才認得出掃的是哪一格。 */
const FIELD_LABELS: Readonly<Record<Exclude<ParameterSweepField, 'strategyScriptParameter'>, LocalizedTextVo>> = {
  stopLossPercentage: new LocalizedTextVo('止損距離', 'Stop-loss distance'),
  takeProfitPercentage: new LocalizedTextVo('止盈距離', 'Take-profit distance'),
  entryCostPercentage: new LocalizedTextVo('進場成本率', 'Entry cost rate'),
  exitCostPercentage: new LocalizedTextVo('出場成本率', 'Exit cost rate'),
  leverage: new LocalizedTextVo('槓桿倍數', 'Leverage'),
  slippagePercentage: new LocalizedTextVo('滑點', 'Slippage'),
}

/**
 * Domain Model：被掃的那一格叫什麼。
 *
 * 填軸的選單、回測紀錄那一句、熱度圖的軸名都從這裡取同一個名字——
 * 交易服務回來的 `label` 只有中文，畫面自己照語言說。
 * 策略腳本參數用它自己的名字；交易策略的另冠上信號來源（「趨勢 · 均線週期」），
 * 因為兩個來源可以宣告同名的參數。認不得的欄位（較新的交易服務）原名照寫。
 */
export class ParameterSweepFieldDomain {
  readonly field: ParameterSweepField | null

  constructor(
    private readonly rawField: string,
    readonly strategyScriptParameterName: string,
    readonly signalSourceLabel: string,
  ) {
    this.field = PARAMETER_SWEEP_FIELDS.find(field => field === rawField) ?? null
  }

  label(): LocalizedTextVo {
    if (this.field === null) {
      return new UntranslatedTextVo(this.rawField)
    }
    if (this.field !== 'strategyScriptParameter') {
      return FIELD_LABELS[this.field]
    }

    return new UntranslatedTextVo(this.signalSourceLabel === ''
      ? this.strategyScriptParameterName
      : `${this.signalSourceLabel} · ${this.strategyScriptParameterName}`)
  }
}
