# 發布規劃 v0.10.1

- 類型：maintenance
- 狀態：draft
- 產品版號：`v0.10.1`（本文件是產品版號的唯一指派點。上一份發布規劃是 `v0.10.0`，這是下一個 patch）
- Milestone：無，維護型發布
- 發布分支：`release/v0.10`，從產品 tag `v0.10.0` 重建，修正用 `git cherry-pick -x` 帶入
- 這次發布的單元：fact-kit-js（npm `fact-kit`）。fact-kit-facts、fact-kit-py、fact-kit-rs、fact-kit-go、fact-kit-swift 不入版
- 階段路徑：政策檔 `release-policy.json` 的 fact-kit-js 是 `["alpha", "ga"]`

## 含哪些工作

| PR                                                                      | 單元                                                               | 狀態   |
| :---------------------------------------------------------------------- | :----------------------------------------------------------------- | :----- |
| #139 fix: 讀者 include 的 pending 列在同一個界線上勝過沒有 pending 的列 | fact-kit-js、fact-kit-py、fact-kit-rs、fact-kit-go、fact-kit-swift | 已合回 |

#139 讓選列在界線與條件數都相同時，選讀者 include 的 pending 列，`check` 不再把「`next` 列 + 同界線的 pending 列」報成 `ambiguous-rows`。keyvoke 的 CI 綁定事件限制規格（unikeel/keyvoke#154）要用這個寫法，等的就是 fact-kit-js 的這一版。

這次只發 npm 上的 fact-kit-js。#139 對 fact-kit-py、fact-kit-rs、fact-kit-go、fact-kit-swift 的同一條規則修改已合進 main，留給下一次發布入版。在那之前，這四種讀者遇到這個新寫法時照固定的 canonical 規則挑列，可能和 fact-kit-js 選到不同列。

main 上 v0.10.0 之後只有 #139，沒有要排除的變更。

## 各單元版號

GA 當下由工具產出後貼入，不手抄。預期 fact-kit-js 0.15.1，實際以 release-please 的 Release PR 為準。

| 單元    | 實作版號 | tag     |
| :------ | :------- | :------ |
| product | 0.10.1   | v0.10.1 |

## 破壞性變更

無。已經通過 `check` 的 index，每個讀者選到的列不變。以前被 `check` 擋下的寫法現在可以 build。

## 怎麼退

- 可回退：消費端把 `fact-kit` 釘回 0.15.0。
- 不可回退：已推送的 tag 與已發布到 npm 的版本，補救再發下一個修補版。

## 變更過程

- 0.10 線的 alpha.1：從 `v0.10.0` 重建發布分支，cherry-pick #139
- GA
