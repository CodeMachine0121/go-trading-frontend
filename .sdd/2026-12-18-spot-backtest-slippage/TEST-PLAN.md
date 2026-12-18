# Test Plan — 現貨回測的滑點（go-trading-frontend）

**Mode:** code-first

| ID | Story | Case | Expected outcome | Status |
|----|-------|------|------------------|--------|
| C1 | US-01 | Spot script pane shows the slippage field | exactly one `backtest-slippage-input`; no leverage / trading-mode fields | done |
| C2 | US-01 | Spot trading-strategy pane shows the same field | the shared field is present and submits | done |
| C3 | US-01 | Contract replay has only one slippage field | contract panes keep one field (shared component) | done |
| C4 | US-01 | Filled in → sent | spot script and spot trading-strategy requests carry `slippagePercentage` "0.05"/"1"; contract trading strategy too | done |
| C5 | US-01 | Left blank → not sent | body has no `slippagePercentage`; request value is zero | done |
| C6 | US-01 | -1 refused in place | not submitted; message 「滑點不得為負——負的滑點等於每一筆都成交得比市價好」 beside the slippage field | done |
| C7 | US-01 | 101 refused in place | not submitted; 「滑點不得超過 100%——那會讓賣出的成交價變成負數」 | done |
| C8 | US-01 | Exactly 100 | submitted | done |
| C9 | US-01 | Not a number | 「滑點請填一個數字」 on field `slippage` | done |
| C10 | US-01 | Trading service refusal naming `slippage` | lands as a field error on `slippage` | done |
| C11 | US-01 | Contract submissions unchanged | leverage / trading mode / slippage still sent; contract tests green | done |
| C12 | — | Conditions model asks slippage after costs | refusal on `slippage` from `BacktestConditionsDomain` | done |
