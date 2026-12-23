import type { ExecutionMode } from '~/domain/models/vo/execution-mode-vo'
import { EXECUTION_MODES } from '~/domain/models/vo/execution-mode-vo'
import type { FillTiming } from '~/domain/models/vo/fill-timing-vo'
import { ExecutionModeOptionDto } from '~/domain/models/dto/execution-mode-option-dto'
import { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

const EXECUTION_MODE_DESCRIPTIONS: Readonly<Record<ExecutionMode, { label: LocalizedTextVo, description: LocalizedTextVo }>> = {
  singlePosition: {
    label: new LocalizedTextVo('單一倉位', 'Single position'),
    description: new LocalizedTextVo('買入信號開倉，賣出信號平倉。', 'A buy signal opens the position, a sell signal closes it.'),
  },
  dcaAccumulation: {
    label: new LocalizedTextVo('定期定額累積', 'DCA accumulation'),
    description: new LocalizedTextVo('定期投入一筆錢，照買入信號分批買進，從頭到尾不賣。', 'Pays in on a schedule, buys in tranches on buy signals and never sells.'),
  },
}

/**
 * Domain Model：一種執行模式。
 *
 * 整個專案只有這裡比對執行模式的值；其他地方問它「累不累積」。
 * 認不得或沒說的讀成單一倉位——那是這個選項出現以前唯一的做法。
 */
export class ExecutionModeDomain {
  readonly value: ExecutionMode

  constructor(declared: string | null | undefined) {
    this.value = EXECUTION_MODES.find(candidate => candidate === declared) ?? 'singlePosition'
  }

  /** 定期投入、只買不賣。 */
  get accumulates(): boolean {
    return this.value === 'dcaAccumulation'
  }

  /** 交易服務在這個模式下的預設成交時點，表單從同一種開始。 */
  get defaultFillTiming(): FillTiming {
    return this.accumulates ? 'nextOpen' : 'close'
  }

  label(): LocalizedTextVo {
    return EXECUTION_MODE_DESCRIPTIONS[this.value].label
  }

  description(): LocalizedTextVo {
    return EXECUTION_MODE_DESCRIPTIONS[this.value].description
  }

  toOptionDto(): ExecutionModeOptionDto {
    return new ExecutionModeOptionDto(this.value, this.label())
  }
}
