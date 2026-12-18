import type { ParameterSweepField } from '~/domain/models/vo/parameter-sweep-field-vo'
import type { ParameterSweepAxisDto } from '~/domain/models/dto/parameter-sweep-axis-dto'
import type { ParameterSweepScriptParameterDto } from '~/domain/models/dto/parameter-sweep-script-parameter-dto'
import { ParameterSweepFieldOptionDto } from '~/domain/models/dto/parameter-sweep-field-option-dto'
import { ParameterSweepFieldDomain } from '~/domain/models/domains/parameter-sweep-field-domain'

/** 四種回測都掃得到的那幾格。 */
const REPLAY_CONDITION_FIELDS: readonly ParameterSweepField[] = [
  'stopLossPercentage', 'takeProfitPercentage', 'entryCostPercentage', 'exitCostPercentage',
]

/** 只有合約帳戶上的重演才有的那兩格：現貨不借錢、也不收滑點那一格。 */
const CONTRACT_CONDITION_FIELDS: readonly ParameterSweepField[] = ['leverage', 'slippagePercentage']

/**
 * Domain Model：這一次回測能掃哪幾格。
 *
 * 回測條件在前、策略腳本參數在後；交易策略的參數冠上信號來源。
 */
export class ParameterSweepFieldOptionsDomain {
  constructor(
    private readonly replaysOnContractAccount: boolean,
    private readonly scriptParameters: readonly ParameterSweepScriptParameterDto[],
  ) {}

  toOptionDtos(): ParameterSweepFieldOptionDto[] {
    const conditionFields = this.replaysOnContractAccount
      ? [...REPLAY_CONDITION_FIELDS, ...CONTRACT_CONDITION_FIELDS]
      : REPLAY_CONDITION_FIELDS

    return [
      ...conditionFields.map(field => new ParameterSweepFieldOptionDto(
        field, new ParameterSweepFieldDomain(field, '', '').label(), field, '', '')),
      ...this.scriptParameters.map(parameter => new ParameterSweepFieldOptionDto(
        `strategyScriptParameter:${parameter.signalSourceLabel}:${parameter.name}`,
        new ParameterSweepFieldDomain(
          'strategyScriptParameter', parameter.name, parameter.signalSourceLabel).label(),
        'strategyScriptParameter',
        parameter.name,
        parameter.signalSourceLabel)),
    ]
  }

  /**
   * 這幾軸裡還掃得到的那幾軸，照原來的順序。換了一支策略腳本、刪了一個參數、
   * 或交易策略改存後信號來源換了名字，指著舊東西的那一軸就沒有東西可掃了。
   */
  keepOffered(axes: readonly ParameterSweepAxisDto[]): ParameterSweepAxisDto[] {
    const options = this.toOptionDtos()

    return axes.filter(axis => options.some(option => option.field === axis.field
      && option.strategyScriptParameterName === axis.strategyScriptParameterName
      && option.signalSourceLabel === axis.signalSourceLabel))
  }
}
