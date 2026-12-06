# 發布規劃 v0.11.0

- 類型：feature
- 狀態：draft
- 產品版號：`v0.11.0`（本文件是產品版號的唯一指派點。上一份發布規劃是 `v0.10.1`，這是下一個 minor）
- Milestone：無
- 發布分支：`release/v0.11`，從 main 的 `444b266` 切出
- 這次發布的單元：fact-kit-js（npm `fact-kit`）與 fact-kit-facts（npm `fact-kit-facts`）。fact-kit-py、fact-kit-rs、fact-kit-go、fact-kit-swift 不入版
- 階段路徑：政策檔 `release-policy.json` 的 fact-kit-js 與 fact-kit-facts 都是 `["alpha", "ga"]`

## 含哪些工作

| PR                                                           | 單元                        | 狀態   |
| :----------------------------------------------------------- | :-------------------------- | :----- |
| #143 feat(kit): diff 加 --published 擋下改寫已發布的 fact 列 | fact-kit-js、fact-kit-facts | 已合回 |

#143 新增 `fact-kit diff --published <old> <new>`。它只比對舊 index 裡已發布的列，新 index 改寫或刪掉這些列時以結束碼 1 回報。產品倉的 PR CI 拿 registry 上一版的 index 當 `<old>`，就能擋下改寫已發布版本的 fact。unikeel/keyvoke 等的就是 fact-kit-js 的這一版。

fact-kit-js 的 changelog 也列出 #139。#139 已在 v0.10.1 以修補版發布，這裡是 release-please 從上一次 main 的切點起算時一併列出。

## 各單元版號

GA 當下由工具產出後貼入，不手抄。預期 fact-kit-js 0.16.0、fact-kit-facts 0.11.0，實際以 release-please 的 Release PR 為準。

| 單元    | 實作版號 | tag     |
| :------ | :------- | :------ |
| product | 0.11.0   | v0.11.0 |

## 破壞性變更

無。不給 `--published` 時 `diff` 的行為與輸出不變。

## 怎麼退

- 可回退：消費端把 `fact-kit` 釘回 0.15.1。
- 不可回退：已推送的 tag 與已發布到 npm 的版本，補救再發下一個修補版。

## 變更過程

- alpha.1：從 main 切發布分支，釘 next 列成 0.16.0-alpha.1
- GA
