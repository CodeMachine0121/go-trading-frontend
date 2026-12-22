import type { BacktestRunDto } from '~/domain/models/dto/backtest-run-dto'
import type { BacktestResultDto } from '~/domain/models/dto/backtest-result-dto'
import type { ParameterSweepMatrixDto } from '~/domain/models/dto/parameter-sweep-matrix-dto'
import type { WalkForwardValidationViewDto } from '~/domain/models/dto/walk-forward-validation-view-dto'

/**
 * DTO：點開一筆輪次看到的——輪次本身，以及完成時的成績單（與當場回測回來的同一個形狀）；
 * 完成的參數掃描帶的是矩陣、完成的滾動驗證帶的是每窗格的結果，三者不會同時有。
 */
export class BacktestRunDetailDto {
  constructor(
    public readonly run: BacktestRunDto,
    public readonly result: BacktestResultDto | null,
    public readonly parameterSweep: ParameterSweepMatrixDto | null = null,
    public readonly walkForwardValidation: WalkForwardValidationViewDto | null = null,
  ) {}
}
