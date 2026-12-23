import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'
import type { BacktestPortfolioOverviewDto } from '~/domain/models/dto/backtest-portfolio-overview-dto'
import type { FillTiming } from '~/domain/models/vo/fill-timing-vo'

/** DTO：照這一次的執行設定，表單該問哪幾格。畫面照它顯示，不自己比對執行模式。 */
export class BacktestExecutionOverviewDto {
  constructor(
    /** 選著的那一種執行模式怎麼操作，寫在選單下面的那一句。 */
    public readonly modeDescription: LocalizedTextVo,
    /** 定期投入、只買不賣：問投入與分批那幾格，不問初始資金、押多少、出場價位與出場成本。 */
    public readonly accumulates: boolean,
    /** 能不能切驗證段、掃參數、做滾動驗證。 */
    public readonly allowsSegmentsAndSweeps: boolean,
    /** 使用者沒動過成交時點時，從哪一種開始。 */
    public readonly defaultFillTiming: FillTiming,
    /** 選著的那一種買法要不要另外填一筆金額。 */
    public readonly asksTrancheAmount: boolean,
    /** 投資組合的即時說明；只重演一個標的時是 `null`，那時問的是交易標的那一格。 */
    public readonly portfolio: BacktestPortfolioOverviewDto | null,
  ) {}
}
