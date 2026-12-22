import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import { UntranslatedTextVo } from '~/domain/models/vo/untranslated-text-vo'

/** 效率是一個比值，不是百分比：寫到小數點後兩位。 */
const EFFICIENCY_FRACTION_DIGITS = 2

/**
 * Domain Model：滾動驗證效率怎麼寫——交易服務給的比值照寫，給 `null` 就是「無法計算」。
 * 列表那一句與結果畫面那張卡寫的是同一個數字，所以寫法只在這裡。
 */
export class WalkForwardEfficiencyDomain {
  constructor(private readonly walkForwardEfficiency: number | null) {}

  get isComputed(): boolean {
    return this.walkForwardEfficiency !== null
  }

  text(): LocalizedTextVo {
    return this.walkForwardEfficiency === null
      ? new LocalizedTextVo('無法計算', 'Cannot be computed')
      : new UntranslatedTextVo(this.walkForwardEfficiency.toFixed(EFFICIENCY_FRACTION_DIGITS))
  }
}
