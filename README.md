# TrainTrackerJP

日本全国の鉄道情報 (走行位置・時刻表・発車標・編成・設備・運用・乗換) を統合して閲覧できる、オープンソースの Web アプリです。
UI・デザイン・画面構成は完全オリジナルです。**遅延情報は取得せず**、各鉄道会社の公式運行情報ページへのリンクを掲載します。

> 11 路線のサンプルデータで動作します。時刻表・走行位置は概算のサンプルであり、実際のダイヤではありません。

## 主な機能

- 列車走行位置 (駅ごとのボックスと上り/下り線を縦に並べた路線ダイアグラム、10 秒ごとに更新、クリックで詳細)
- 列車詳細 (編成・運用・設備・停車駅と到着/発車時刻・のりば)
- 駅時刻表 / LED 風の駅発車標 (ダークモード対応)
- 編成情報 (Recharts による製造年グラフ) / 設備情報 / 運用表タイムライン
- 路線一覧 (鉄道会社 23 社分の登録枠) / 外部リンク (運行情報) ページ
- 乗換案内 (ダイクストラ法: 駅×路線をノードとし、乗換 5 分のペナルティで乗換回数も考慮)
- お気に入り (駅・路線・列車・編成。ブラウザ保存、ログイン時は API 経由で DB にも保存) / 最近見た列車
- 検索 (路線・駅・列車・編成)
- 管理画面 (認証付き CRUD。鉄道会社・路線・駅・駅順・種別・列車・停車駅・時刻表・編成・設備・運用表・外部リンク・お知らせ)

## 使用技術

Next.js 14 (App Router) / React 18 / TypeScript / Tailwind CSS (shadcn/ui 方式のコンポーネント) / Zustand /
Prisma ORM + PostgreSQL / Recharts / jose (JWT セッション) + bcryptjs /
ESLint / Prettier / Husky / lint-staged / Docker / GitHub Actions / Vercel

## インストール手順

前提: Node.js 18.18 以上 (推奨 20)、PostgreSQL 14 以上。

```bash
git clone <このリポジトリのURL> TrainTrackerJP
cd TrainTrackerJP
npm install
cp .env.example .env      # DATABASE_URL などを環境に合わせて編集
npx prisma migrate dev    # マイグレーション適用
npm run db:seed           # サンプルデータ投入 (再実行可能)
npm run dev
```

http://localhost:3000 を開きます。

PostgreSQL が手元にない場合は `docker compose up -d db` で DB だけ起動できます (`.env.example` の `DATABASE_URL` がそのまま使えます)。

### 管理画面

http://localhost:3000/admin/login

seed が `.env` の `ADMIN_MEMBER_ID` / `ADMIN_PASSWORD` (既定: `admin` / `admin1234`) の管理者を作成します。ログイン時は「会員ID」とパスワードを入力します。
**公開環境では必ず変更し、`AUTH_SECRET` も 32 文字以上のランダム値にしてください。**

### スクリプト

| コマンド               | 内容                             |
| ---------------------- | -------------------------------- |
| `npm run dev`          | 開発サーバー                     |
| `npm run build`        | 本番ビルド                       |
| `npm run lint`         | ESLint                           |
| `npm run format:check` | Prettier チェック                |
| `npm run typecheck`    | 型チェック                       |
| `npm test`             | 乗換探索 (ダイクストラ) のテスト |
| `npm run db:seed`      | サンプルデータ投入 (再実行可能)  |

## Docker 手順

```bash
cp .env.example .env     # AUTH_SECRET を安全な値に変更
docker compose up --build
# 初回のみサンプルデータ投入
docker compose exec app npx prisma db seed
```

http://localhost:3000 で起動します。アプリ起動時に `prisma migrate deploy` が自動実行されます。
HTTPS 配下で運用する場合は `COOKIE_SECURE=true` を設定してください。

## 本体アプリ (静的版 / GitHub Pages)

`docs/` が本体アプリです。DB・サーバー不要 (HTML/CSS/JS + `data.json`) で、GitHub Pages でそのまま URL を開けます。

1. リポジトリを GitHub に push する
2. **Settings → Pages → Source** を「GitHub Actions」(または Branch: `main` / フォルダ: `/docs`)にする
3. 公開 URL: `https://<ユーザー名>.github.io/<リポジトリ名>/`

収録: 山手線・中央線快速・東海道線・東海道新幹線・JR京都線・大阪環状線・銀座線・丸ノ内線・東横線・小田急小田原線・井の頭線 (11 路線 / 約170駅)。
乗換案内は複数候補 (最短時間 / 乗換少 / 別ルート)・乗換時間設定・出発時刻指定に対応します。

> 収録データの駅間時間・時刻表・列車は**サンプル(概算)**です。実際のダイヤは各社公式サイトで確認してください。公式サイトのデータを無断で転載しないでください。

### データの追加方法

- **管理画面**: 鉄道会社・路線・駅・列車などを画面から追加・編集します。列車には「曜日」「臨時」(臨時は運行日必須) を設定でき、一覧は列車番号順で、番号・行き先・路線・鉄道会社・設備で検索できます。
- **管理画面**: 「管理」から会社・路線・駅・列車・時刻表(自動生成)・編成・種別・リンク・お知らせを追加/編集/削除できます。路線色は会社・路線名から自動設定されます。
- 編集内容はそのブラウザ (IndexedDB) にのみ保存されます。全員に公開するには「JSONを書き出す」で得たファイルを `docs/data.json` に置き換えて commit / push してください。
- **設備**: 管理画面の「設備」タブで Wi-Fi などの設備項目を追加でき、列車ごとにチェックできます。Excel の「設備」シートでも追加できます。
- **席番表**: 列車ごとに「号車,区分,列数,配列」(例: `1,自由席,17,ABC|DE`) を登録すると、列車詳細に席番表 (表) が表示されます。Excel の「席番表」シートでも入力できます。

### 管理画面の認証

管理画面はログインしないと開けません。パスワードは PBKDF2-SHA256 のハッシュとして保存し、平文は保存しません。

- 認証情報を公開サイトに適用する: `npm run admin:auth -- <会員ID> <パスワード>` で `docs/admin-auth.json` を作り、commit / push します (パスワードは 10 文字以上、推測されにくいものにしてください)。
- ファイルが無い場合は、初回アクセス時にそのブラウザで管理者を登録します。
- 静的サイトの認証はブラウザ内で行うため、サーバー型の認証ほど強固ではありません。公開データを書き換えるには GitHub の権限が必要です。高い安全性が必要な場合は、認証付きの Next.js 版を使用してください。

サンプル路線データを再生成する場合: `npm run build:data`

Next.js 版 (Prisma + PostgreSQL + 認証付き管理画面) はサーバーを用意できる場合のオプションです。

## Vercel

1. 外部の PostgreSQL (Neon / Supabase 等) を用意し、環境変数 `DATABASE_URL` / `AUTH_SECRET` を設定します。
2. `vercel-build` スクリプトがマイグレーションを含めてビルドします。
3. 初回のみ手元から `DATABASE_URL=... npx prisma db seed` で初期データを投入します。

## ディレクトリ構成

```
.
├── prisma/
│   ├── schema.prisma        # DB スキーマ
│   ├── migrations/          # マイグレーション
│   └── seed.ts              # サンプルデータ
├── src/
│   ├── app/
│   │   ├── page.tsx         # ホーム
│   │   ├── positions/       # 列車走行位置
│   │   ├── trains/[id]/     # 列車詳細
│   │   ├── timetable/ board/ formations/ equipment/ operations/
│   │   ├── lines/ route/ links/ search/
│   │   ├── admin/           # 管理画面 (ログイン + 汎用 CRUD)
│   │   └── api/             # Route Handlers
│   ├── components/          # UI コンポーネント (ui/ は shadcn/ui 方式)
│   ├── lib/                 # prisma, auth, routing(ダイクストラ), store(Zustand) ほか
│   └── middleware.ts        # /admin, /api/admin の認証ガード
├── Dockerfile / docker-compose.yml
└── .github/workflows/       # build.yml, lint.yml
```

## API

| メソッド        | パス                          | 内容                                 |
| --------------- | ----------------------------- | ------------------------------------ |
| GET             | `/api/positions?lineId=`      | 列車位置 (座標は駅間 + 進捗から算出) |
| GET             | `/api/search?q=`              | 路線・駅・列車・編成の横断検索       |
| GET             | `/api/stations`               | 駅一覧                               |
| GET             | `/api/route-search?from=&to=` | 最短ルート (駅 ID)                   |
| GET             | `/api/board?stationId=`       | 現在時刻以降の発車 8 件              |
| GET/POST/DELETE | `/api/favorites`              | お気に入り (要ログイン)              |
| POST            | `/api/auth/login` `/logout`   | セッション (HttpOnly Cookie の JWT)  |
| GET/POST        | `/api/admin/[resource]`       | 管理 CRUD 一覧/作成 (ADMIN のみ)     |
| PUT/DELETE      | `/api/admin/[resource]/[id]`  | 管理 CRUD 更新/削除 (ADMIN のみ)     |

## 他社・他路線の追加方法

管理画面、または `prisma/seed.ts` の `COMPANIES` / `LINES` / `STATIONS` に追加します。
路線の駅順 (`LineStation`) と駅間所要分を登録すれば、乗換案内・走行位置地図に自動で反映されます。
実データ (公式オープンデータ等) を取り込む場合は、ライセンスを確認のうえ利用してください。

## スクリーンショット

<!-- 画像を docs/screenshots/ に配置して差し替えてください -->

| 画面     | スクリーンショット |
| -------- | ------------------ |
| ホーム   | _(準備中)_         |
| 走行位置 | _(準備中)_         |
| 駅発車標 | _(準備中)_         |
| 乗換案内 | _(準備中)_         |

## 今後の開発予定

- 公式オープンデータ (GTFS / ODPT 等) の取り込み
- 実際の走行位置データ連携
- 祝日カレンダー対応の時刻表
- 管理画面のユーザー管理・CSV インポート
- お気に入りのログイン時の端末間同期 UI
- E2E テストの追加

## ライセンス

[MIT](./LICENSE)

## 時刻表・走行位置・乗換案内

- 時刻表は列車の発車時刻から自動作成されます。走行位置は登録ダイヤと現在時刻 (JST) から計算します。
- 乗換案内は経由駅 (3つまで)・乗車日・出発/到着時刻・乗換時間 (駅ごとの標準 `transferMin`) を指定できます。
- 祝日は未対応 (土日のみ土休日扱い)。サンプルダイヤは目安です。
