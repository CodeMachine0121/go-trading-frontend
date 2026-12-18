import type { ParameterSweepField } from '~/domain/models/vo/parameter-sweep-field-vo'

/** DTO：填軸時畫面要知道的三件事——共幾格（還算不出來是 `null`）、還能不能加一軸、哪幾格條件被掃了。 */
export class ParameterSweepOverviewDto {
  constructor(
    public readonly cellCount: number | null,
    public readonly canAddAxis: boolean,
    public readonly sweptFields: readonly ParameterSweepField[],
  ) {}
}
