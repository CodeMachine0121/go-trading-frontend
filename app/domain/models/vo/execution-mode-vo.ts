/**
 * VO：一次現貨重演怎麼操作，沿用交易服務的詞。
 *
 * `singlePosition` 是單一倉位（預設，也是這個選項出現以前唯一的做法）；
 * `dcaAccumulation` 是定期投入、照信號分批買進、從頭到尾不賣。
 */
export type ExecutionMode = 'singlePosition' | 'dcaAccumulation'

export const EXECUTION_MODES: readonly ExecutionMode[] = ['singlePosition', 'dcaAccumulation']
