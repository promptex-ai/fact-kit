# 發布規劃 v0.10.0

- 類型：milestone
- 狀態：draft
- 產品版號：`v0.10.0`（本文件是產品版號的唯一指派點。上一份發布規劃是 `v0.9.2`，這是下一個 minor）
- Milestone：無，這次發布的工作都已合回 main
- 發布分支：`release/v0.10`，從 main 切出
- 這次發布的單元：fact-kit-js（npm `fact-kit`）、fact-kit-facts（npm `fact-kit-facts`）。fact-kit-py、fact-kit-rs、fact-kit-go、fact-kit-swift 不入版
- 階段路徑：政策檔 `release-policy.json` 的 fact-kit-js 與 fact-kit-facts 都是 `["alpha", "ga"]`

## 含哪些工作

| PR                                                                        | 單元                        | 狀態   |
| :------------------------------------------------------------------------ | :-------------------------- | :----- |
| #134 feat(kit): pin 加 --release-pending，把這次發布的 pending 列一起釘版 | fact-kit-js、fact-kit-facts | 已合回 |

v0.9.2 之後 main 上另有 #132（Go 樣本的 go.sum）與 #133（`.gitignore`），兩者都不在任何單元的目錄裡，不影響入版。

#134 讓 `fact-kit pin` 接受可重複的 `--release-pending <label>`（程式介面 `PinOptions.releasePending`）。`since` 是 `next`（或結尾是 `next` 的陣列）且 `pending` 是指定標籤的列，釘成這次的版號並刪掉 `pending`。其他標籤的 pending 列照舊保留，帶 spread 或 computed key 的列與 `pending` 不是字串字面值的列不改並在 stderr 警告。`PinResult.changed` 每項多 `released` 欄位。fact-kit-facts 的 `fact-kit.cli` 加 `since: 'next'` 的一列。

`facts/fact-kit-js/test/fact-kit-spec.test.ts` 拿 fact-kit-facts 的 head fact 對照 fact-kit-js 的實作，只發其中一個單元時這個測試會失敗，所以兩個單元一起發。

## 各單元版號

GA 當下由工具產出後貼入，不手抄。預期 fact-kit-js 0.15.0、fact-kit-facts 0.10.0，實際以 release-please 的 Release PR 為準。

| 單元    | 實作版號 | tag     |
| :------ | :------- | :------ |
| product | 0.10.0   | v0.10.0 |

## 破壞性變更

無。沒給 `--release-pending` 時 pin 的改寫結果與輸出不變。`PinResult.changed` 的項目多一個欄位，用深度相等比對整個物件的呼叫者要補上 `released`。index 格式不變。

## 怎麼退

- 可回退：消費端把 `fact-kit` 與 `fact-kit-facts` 釘回 0.14.2 與 0.9.2，發布工具改回不帶 `--release-pending` 的 pin。
- 不可回退：已推送的 tag 與已發布到 npm 的版本，補救走上線後修補（`release/v0.10` 從 `v0.10.0` 重建）。

## 變更過程

- 0.10 線的 alpha.1：切發布分支，入版單元 fact-kit-js 與 fact-kit-facts
- GA
