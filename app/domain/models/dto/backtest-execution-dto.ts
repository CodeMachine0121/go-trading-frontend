import type { ExecutionMode } from '~/domain/models/vo/execution-mode-vo'
import type { DcaAccumulationDto } from '~/domain/models/dto/dca-accumulation-dto'

/** DTO：這一次怎麼操作。沒用到的那一組設定也在裡面，切過去再切回來，填過的字還在。 */
export class BacktestExecutionDto {
  constructor(
    public readonly executionMode: ExecutionMode,
    public readonly dcaAccumulation: DcaAccumulationDto,
  ) {}
}
