/**
 * VO：聽到一次買入信號買多少。
 *
 * `fixedAmount` 是固定的一筆錢；`halfRemainingBudget` 是這一期剩餘預算的一半，不必另外填金額。
 */
export type OrderSizingMode = 'fixedAmount' | 'halfRemainingBudget'

export const ORDER_SIZING_MODES: readonly OrderSizingMode[] = ['fixedAmount', 'halfRemainingBudget']
