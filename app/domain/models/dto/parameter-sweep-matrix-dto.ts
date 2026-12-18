import type { ParameterSweepHeatmapDto } from '~/domain/models/dto/parameter-sweep-heatmap-dto'

/** 熱度圖讀哪一段成績單：整段，或有驗證起點時的調參段、驗證段。 */
export type ParameterSweepSegment = 'whole' | 'inSample' | 'validation'

/** DTO：一段——它可以選的每一個數字各一張熱度圖，以及預設選哪一個。 */
export class ParameterSweepSegmentDto {
  constructor(
    public readonly segment: ParameterSweepSegment,
    public readonly defaultMetricKey: string,
    public readonly heatmaps: readonly ParameterSweepHeatmapDto[],
  ) {}
}

/**
 * DTO：點開一次參數掃描看到的矩陣，每一段、每一個數字的熱度圖都已經算好。
 *
 * 換數字、換段落因此只是挑一張，畫面不必再問任何規則。第一段就是預設段。
 */
export class ParameterSweepMatrixDto {
  constructor(
    public readonly segments: readonly ParameterSweepSegmentDto[],
  ) {}
}
