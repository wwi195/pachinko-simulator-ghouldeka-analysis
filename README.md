# pachinko-simulator-ghouldeka-analysis

「e東京喔種 超デカ超一撃ver」の長期収支検証ツール。演出は持たず、条件を入力して「結果を見る」を押すと、指定日数分シミュレーションした結果（累積収支の推移グラフ、勝率・最大利益・最大損失、日次収支の分布）を一括表示する。

既存の `pachinko-simulator-ghouldeka`（同じ台を対象にした演出込みプレイ体験版）とは別物・別リポジトリ。

## 使い方

`index.html` をブラウザで開く。ビルド不要。

## テスト

```bash
npm test
```

`logic.js` の確率・収支ロジックを `node:test` でユニットテストしている。
