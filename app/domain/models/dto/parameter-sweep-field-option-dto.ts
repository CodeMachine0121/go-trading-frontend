import type { ParameterSweepField } from '~/domain/models/vo/parameter-sweep-field-vo'
import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/** DTO：掃描軸參數選單上的一項。`key` 在這份選單裡唯一，給選單當值用。 */
export class ParameterSweepFieldOptionDto {
  constructor(
    public readonly key: string,
    public readonly label: LocalizedTextVo,
    public readonly field: ParameterSweepField,
    public readonly strategyScriptParameterName: string,
    public readonly signalSourceLabel: string,
  ) {}
}
