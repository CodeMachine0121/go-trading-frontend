import type { SignalSourceChoicesDto } from '~/domain/models/dto/signal-source-choices-dto'

/** DTO：一次載入所有行情種類各自可用的訊號來源選項與短缺狀態。 */
export class SignalSourceChoicesByKindDto {
  constructor(
    public readonly kCandle: SignalSourceChoicesDto,
    public readonly contractKCandle: SignalSourceChoicesDto,
  ) {}
}
