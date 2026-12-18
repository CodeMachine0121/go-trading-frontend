import { ParameterSweepFieldDomain } from '~/domain/models/domains/parameter-sweep-field-domain'

/** Entity：交易服務記下的一軸，原樣——掃哪一格、哪一個參數與信號來源、展開後的每一個值（原字串）。 */
export class ParameterSweepAxis {
  constructor(
    public readonly field: string,
    public readonly strategyScriptParameterName: string,
    public readonly signalSourceLabel: string,
    public readonly values: readonly string[],
  ) {}

  toFieldDomain(): ParameterSweepFieldDomain {
    return new ParameterSweepFieldDomain(this.field, this.strategyScriptParameterName, this.signalSourceLabel)
  }
}
