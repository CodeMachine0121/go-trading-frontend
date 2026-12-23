/** VO：多久投入一次。投入日固定是每一期的第一個交易日。 */
export type DepositInterval = 'monthly' | 'weekly'

export const DEPOSIT_INTERVALS: readonly DepositInterval[] = ['monthly', 'weekly']
