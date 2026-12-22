import type { LocalizedTextVo } from '~/domain/models/vo/localized-text-vo'

/**
 * DTO：填滾動驗證時畫面要知道的三件事——
 * 會切出幾個窗格、試算幾次（還算不出來是 `null`）；擋住送出的那一句（沒擋是 `null`）；送出鍵要不要停用。
 */
export class WalkForwardValidationOverviewDto {
  constructor(
    public readonly hint: LocalizedTextVo | null,
    public readonly blockingMessage: LocalizedTextVo | null,
    public readonly blocksSubmission: boolean,
  ) {}
}
