import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/** DTO：買進明細的一列，已經可以直接畫；時間照使用者選的時區寫，所以仍是 `Date`。 */
export class DcaOrderDto {
  constructor(
    public readonly symbol: string,
    public readonly time: Date,
    public readonly reasonLabel: LocalizedTextVo,
    public readonly amount: string,
    public readonly price: string,
    public readonly units: string,
    public readonly transactionCost: string,
    public readonly cashBalance: string,
    public readonly remainingBudget: string,
    public readonly averageEntryPrice: string,
  ) {}
}
