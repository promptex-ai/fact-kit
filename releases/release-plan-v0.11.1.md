# 發布規劃 v0.11.1

- 類型：fix
- 狀態：draft
- 產品版號：`v0.11.1`（本文件是產品版號的唯一指派點。上一份發布規劃是 `v0.11.0`，這是它的修補版）
- Milestone：無
- 發布分支：`release/v0.11`，從產品 tag `v0.11.0` 切出，修正從 main 的 `fee5ea2` cherry-pick 進來
- 這次發布的單元：fact-kit-js（npm `fact-kit`）與 fact-kit-facts（npm `fact-kit-facts`）。fact-kit-py、fact-kit-rs、fact-kit-go、fact-kit-swift 不入版
- 階段路徑：政策檔 `release-policy.json` 的 fact-kit-js 與 fact-kit-facts 都是 `["alpha", "ga"]`

## 含哪些工作

| PR                                               | 單元                        | 狀態   |
| :----------------------------------------------- | :-------------------------- | :----- |
| #147 fix(kit): validated-by 只驗未發布的 fact 列 | fact-kit-js、fact-kit-facts | 已合回 |

#147 讓 `fact-kit check` 的 validated-by 只驗還沒發布的列。一列的 since 全是版號、沒有 pending、不晚於 index 的 describes 版號、早於 `--train` 給的版號，才算已發布，不再用最新的 schema 重驗。schema 收緊後，使用方已發布、不能再改的舊列就不會擋住發布線。`diff --published` 共用同一個判斷，沒有 since 的列不再算已發布。blueprint 的 release/v0.23 等的就是這一版。

## 各單元版號

GA 當下由工具產出後貼入，不手抄。預期 fact-kit-js 0.16.1、fact-kit-facts 0.11.1，實際以 release-please 的 Release PR 為準。

| 單元    | 實作版號 | tag     |
| :------ | :------- | :------ |
| product | 0.11.1   | v0.11.1 |

## 破壞性變更

無。validated-by 只放寬已發布列的檢查。`diff --published` 對沒有 since 的列不再比對，這是對齊原本規則的修正。

## 怎麼退

- 可回退：消費端把 `fact-kit` 釘回 0.16.0。
- 不可回退：已推送的 tag 與已發布到 npm 的版本，補救再發下一個修補版。

## 變更過程

- alpha.1：從 v0.11.0 切發布分支，cherry-pick #147，釘 next 列成 0.16.1-alpha.1
- GA
