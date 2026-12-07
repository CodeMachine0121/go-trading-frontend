import type Decimal from 'decimal.js'

/**
 * VO：一根合約 K 線的三條價格線收盤——標記價格、指數價格、溢價指數，以及那一根的起始時間。
 * 不可變、無行為。
 *
 * 指數價格與溢價指數可以沒有值（開始記錄它們之前存下的舊合約 K 線沒有這兩條），那時是 null，不是零。
 */
export class ContractPriceClosesVo {
  constructor(
    public readonly markPrice: Decimal,
    public readonly indexPrice: Decimal | null,
    public readonly premiumIndex: Decimal | null,
    public readonly openTime: Date,
  ) {}
}
