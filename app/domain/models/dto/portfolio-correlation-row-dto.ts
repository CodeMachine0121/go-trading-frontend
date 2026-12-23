/** DTO：相關係數矩陣的一列——這一列是誰，以及它與每一個標的的相關係數，已經可以直接畫。 */
export class PortfolioCorrelationRowDto {
  constructor(
    public readonly symbol: string,
    public readonly correlations: readonly string[],
  ) {}
}
