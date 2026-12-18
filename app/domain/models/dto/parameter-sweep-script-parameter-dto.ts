/**
 * DTO：一個可以拿來掃的策略腳本參數。
 *
 * 重演一支策略腳本時信號來源是空字串；重演交易策略時寫明是哪一個信號來源宣告的——
 * 兩個來源可以宣告同名的參數，交易服務要靠它分辨。
 */
export class ParameterSweepScriptParameterDto {
  constructor(
    public readonly name: string,
    public readonly signalSourceLabel: string = '',
  ) {}
}
