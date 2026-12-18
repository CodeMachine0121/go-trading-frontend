import type { ParameterSweepAxisDto } from '~/domain/models/dto/parameter-sweep-axis-dto'

/** DTO：一次參數掃描的輸入——一到兩軸。沒有軸的時候不是一個空的它，而是沒有它（`null`）。 */
export class ParameterSweepDto {
  constructor(
    public readonly axes: readonly ParameterSweepAxisDto[],
  ) {}
}
