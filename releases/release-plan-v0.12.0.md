# 發布規劃 v0.12.0

- 類型：feature
- 狀態：draft
- 產品版號：`v0.12.0`（本文件是產品版號的唯一指派點。上一份發布規劃是 `v0.11.1`，這是下一個 minor）
- Milestone：無
- 發布分支：`release/v0.12`，從 main 的 `34cde77` 切出
- 這次發布的單元：fact-kit-js（npm `fact-kit`）與 fact-kit-facts（npm `fact-kit-facts`）。fact-kit-py、fact-kit-rs、fact-kit-go、fact-kit-swift 不入版
- 階段路徑：政策檔 `release-policy.json` 的 fact-kit-js 與 fact-kit-facts 都是 `["alpha", "ga"]`

## 含哪些工作

| PR                                                             | 單元                        | 狀態   |
| :------------------------------------------------------------- | :-------------------------- | :----- |
| #151 feat(kit): facts-name 檢查讀政策檔的 hosts 與 publishName | fact-kit-js、fact-kit-facts | 已合回 |

#151 讓 `fact-kit check` 的套件名檢查讀 `release-policy.json` 的 `hosts`、`publishName` 與 `scope`。單元寫了 `hosts` 時，facts 套件名照發布位置推導：匯總套件是 `publishName`，沒寫時是 `@<scope>/<name>`，component 套件一律帶 `@<scope>/`。單元寫了 `hosts` 而政策檔缺 `scope` 時報 `policy-scope`。blueprint 的發布名稱規則等的就是這一版。

fact-kit-js 的 changelog 可能也列出 #147。#147 已在 v0.11.1 以修補版發布，這裡是 release-please 從上一次 main 的切點起算時一併列出。

## 各單元版號

GA 當下由工具產出後貼入，不手抄。預期 fact-kit-js 0.17.0、fact-kit-facts 0.12.0，實際以 release-please 的 Release PR 為準。

| 單元    | 實作版號 | tag     |
| :------ | :------- | :------ |
| product | 0.12.0   | v0.12.0 |

## 破壞性變更

無。單元沒寫 `hosts` 時，套件名檢查的結果不變。

## 怎麼退

- 可回退：消費端把 `fact-kit` 釘回 0.16.1。
- 不可回退：已推送的 tag 與已發布到 npm 的版本，補救再發下一個修補版。

## 變更過程

- alpha.1：從 main 切發布分支，釘 next 列成 0.17.0-alpha.1
- GA
