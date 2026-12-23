import type { ExecutionMode } from '~/domain/models/vo/execution-mode-vo'
import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/** DTO：執行模式選單的一個選項。 */
export class ExecutionModeOptionDto {
  constructor(
    public readonly value: ExecutionMode,
    public readonly label: LocalizedTextVo,
  ) {}
}
