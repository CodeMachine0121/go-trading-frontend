import type { DepositInterval } from '~/domain/models/vo/deposit-interval-vo'
import type { OrderSizingMode } from '~/domain/models/vo/order-sizing-mode-vo'

/**
 * DTO：使用者替定期定額累積填的那幾格，原字串。
 *
 * 數字留字串，與滾動驗證同一個理由：「要大於零」要在送出那一刻才說，不是在打字的那一刻。
 */
export class DcaAccumulationDto {
  constructor(
    public readonly depositAmount: string,
    public readonly depositInterval: DepositInterval,
    /** 每一期剩幾個交易日時把剩餘預算買完；留白就是不強制買進。 */
    public readonly forceDeployDaysBeforeEnd: string,
    /** 已經持有時還能不能再買。 */
    public readonly allowsScaleIn: boolean,
    public readonly orderSizingMode: OrderSizingMode,
    /** 固定金額的那一筆；其他買法用不到它，填過的字照樣留著。 */
    public readonly orderSizingValue: string,
  ) {}
}
