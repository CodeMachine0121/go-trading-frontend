import type { ParameterSweepAxis } from '~/domain/models/entities/parameter-sweep-axis'

/** Entity：一筆輪次是參數掃描時，它掃了哪幾軸、共幾格。列表上就讀得到，不必點開。 */
export class BacktestRunParameterSweep {
  constructor(
    public readonly axes: readonly ParameterSweepAxis[],
    public readonly cellCount: number,
  ) {}
}
