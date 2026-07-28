# プレイ体験版への説明追加 Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** ページ上部（サブタイトル直下）に、プレイ体験版 `pachinko-simulator-ghouldeka` へのリンク付き説明文を常時表示する。

**Architecture:** `index.html` に静的な `<p>` を1つ追加し、`style.css` に控えめな見た目のクラスを1つ追加するのみ。`logic.js`・`app.js`・テストへの変更なし（表示ロジックを含まない純粋な静的テキストのため、node:test の対象外）。

**Tech Stack:** 素のHTML/CSS。

---

### Task 1: 説明文とスタイルの追加

**Files:**
- Modify: `index.html:14`（`<p class="subtitle">` の直後）
- Modify: `style.css:45`（`.subtitle` ルールの直後）

- [ ] **Step 1: `index.html` に説明段落を追加**

`index.html` の該当箇所（既存）:

```html
    <p class="subtitle">e東京喔種 超デカ超一撃ver／演出なし・統計検証用</p>
```

この直後に以下を追加する:

```html
    <p class="source-note">1回転単位で収支をシミュレートするプレイ版（<a href="https://wwi195.github.io/pachinko-simulator-ghouldeka/" target="_blank" rel="noopener">プレイ体験版を試す</a>）をもとに、1000〜4000回転を1日とみなして、最大1000日分の収支を検証するツールです。</p>
```

- [ ] **Step 2: `style.css` にスタイルを追加**

`style.css` の該当箇所（既存）:

```css
.subtitle { color: var(--muted); margin-top: 0; margin-bottom: 24px; font-size: 0.9rem; }
```

この直後に以下を追加する:

```css
.source-note { color: var(--muted); margin-top: -12px; margin-bottom: 24px; font-size: 0.8rem; line-height: 1.5; }
.source-note a { color: var(--accent); }
```

（`.subtitle` が `margin-bottom: 24px` を持つため、`.source-note`側は詰めすぎないよう `margin-top: -12px` で間隔を調整する）

- [ ] **Step 3: ブラウザで見た目を確認**

`index.html` をブラウザで直接開き、以下を確認する:
- サブタイトルの直下に説明文が表示されている
- 「プレイ体験版を試す」がリンクになっており、クリックすると新しいタブで `https://wwi195.github.io/pachinko-simulator-ghouldeka/` が開く
- ライトモード・ダークモードどちらでも文字が読みやすい（`--muted` を使っているため自動で切り替わるはずだが目視確認する）
- レイアウトが崩れていない（サブタイトルとの間隔、フォームとの間隔）

- [ ] **Step 4: Commit**

```bash
git add index.html style.css
git commit -m "プレイ体験版への導線と位置づけの説明を追加"
```

---

## Self-Review Notes

- スコープはspec通り、`index.html`/`style.css`のみの変更で完結。`logic.js`/`app.js`/テストへの変更は不要（ロジックを含まない静的表示のため）。
- プレースホルダーなし。追加するHTML/CSSは全文を本文に記載済み。
