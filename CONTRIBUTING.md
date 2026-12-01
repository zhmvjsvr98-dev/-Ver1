# コントリビューションガイド

TrainTrackerJP へのコントリビュートを歓迎します。

## 開発の流れ

1. Issue を作成するか、既存の Issue にコメントして内容を共有してください。
2. リポジトリを Fork し、`feature/xxx` や `fix/xxx` のブランチを作成します。
3. `npm install` → `.env` を作成 (`cp .env.example .env`) → `npx prisma migrate dev` → `npm run dev`。
4. 変更後、以下がすべて通ることを確認してください。

```bash
npm run lint
npm run format:check
npm run typecheck
npm test
npm run build
```

5. Pull Request を作成してください。変更内容と動作確認方法を記載してください。

コミット時には Husky + lint-staged が ESLint / Prettier を自動実行します。

## 規約

- TypeScript の strict モードを維持します。
- スキーマを変更したら `npx prisma migrate dev --name <説明>` でマイグレーションを追加してください。
- 新しい管理対象は `src/lib/admin-resources.ts` に定義を追加するだけで CRUD が使えます。
- 鉄道会社・路線・駅のデータは `prisma/seed.ts` に追加するか、管理画面から登録できます。

## データと権利について

- 時刻表・路線データを追加する場合は、**ライセンス上利用可能なデータ** (自作・オープンデータ等) のみを使用してください。
- 各社公式サイトの画面・文章・画像・デザインの複製は禁止です。本アプリは完全オリジナルのUIです。
- 遅延情報は取得せず、公式の運行情報ページへのリンクで対応する方針です。

## 行動規範

互いを尊重し、建設的なコミュニケーションを心がけてください。
