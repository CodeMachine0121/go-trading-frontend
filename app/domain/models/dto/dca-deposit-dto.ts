/** DTO：入金紀錄的一列，已經可以直接畫；時間照使用者選的時區寫，所以仍是 `Date`。 */
export class DcaDepositDto {
  constructor(
    public readonly symbol: string,
    public readonly time: Date,
    public readonly amount: string,
    public readonly cashBalance: string,
    public readonly remainingBudget: string,
    public readonly totalDepositedCapital: string,
  ) {}
}
