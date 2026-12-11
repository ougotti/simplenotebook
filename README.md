# Simplenotebook

シンプルなノートアプリケーションを作成する Next.js プロジェクトです。AWS バックエンドと Google OAuth 認証を使用して、Markdown でノートを編集・保存できます。GitHub Pages で静的サイトとして公開されます。

公開サイト: <https://ougotti.github.io/simplenotebook/>

## アーキテクチャ

### フロントエンド
- **Framework**: Next.js 14 (App Router + Pages Router)
- **Styling**: Tailwind CSS
- **認証**: AWS Amplify (Cognito + Google OAuth)
- **デプロイ**: GitHub Pages

### バックエンド (AWS)
- **認証**: Amazon Cognito User Pool (Google IdP連携) + Identity Pool
- **API**: API Gateway + Lambda
- **ストレージ**: S3
- **設定管理**: AWS Secrets Manager (Google OAuth credentials)
- **インフラ**: AWS CDK

### セキュリティ
- **GitHubにシークレットなし**: AWS Secrets Manager + GitHub OIDC
- **S3セキュリティ**: Public Block ALL, SSL強制, ユーザー別アクセス制御
- **CORS保護**: GitHub Pages originのみ許可
- **入力サニタイゼーション**: Lambda関数で実装

## セットアップ

### 自動デプロイ (推奨)

このプロジェクトは **完全自動化されたCI/CD** を使用します。mainブランチにプッシュするだけで、AWS インフラストラクチャの構築から SPA のデプロイまで自動実行されます。

詳細なセットアップ手順は [DEPLOYMENT.md](DEPLOYMENT.md) を参照してください。

### 開発環境

```bash
# 依存関係のインストール
npm install

# 開発サーバー起動 (http://localhost:3000/simplenotebook)
npm run dev

# 本番ビルド
npm run build

# ビルドのプレビュー (http://localhost:3000)
# config.json をプレースホルダへ差し替えてローカルモードで配信する (E2E もこれを使う)
npm run preview

# 本番と同じ config.json のままプレビューする (実際の Cognito 認証が走る)
npm run preview:prod

# 設定ファイルの検証
npm run verify-config
```

### 必要な準備

1. **Google Cloud Console**でOAuthクレデンシャルを作成
2. **AWS Secrets Manager**にクレデンシャルを保存
3. **GitHub OIDC**をAWSで設定
4. **GitHub Secrets**にAWS_ACCOUNT_IDを設定

## 利用できるスクリプト

- `npm run dev` - 開発サーバーを起動
- `npm run build` - GitHub Pages 用に静的サイトをビルド
- `npm run start` - 本番サーバーを起動
- `npm run lint` - ESLint を実行
- `npm run preview` - `out` ディレクトリをローカルモード(認証なし)でプレビュー。E2E の webServer もこれを使う
- `npm run preview:prod` - `out` ディレクトリを本番の `config.json` のままプレビュー(実際の Cognito 認証が走る)

## デプロイメント

`main` ブランチへの push により、[GitHub Actions ワークフロー](.github/workflows/nextjs.yml) が実行され、以下の処理が自動実行されます：

1. **AWS インフラデプロイ**: CDKでCognito、API Gateway、Lambda、S3を構築
2. **設定ファイル生成**: デプロイされたリソースのエンドポイントで config.json を更新
3. **フロントエンドビルド**: Next.js アプリケーションをビルド
4. **GitHub Pages デプロイ**: `out` ディレクトリの内容をGitHub Pages にデプロイ

## 機能

- **Google OAuth認証**: Cognito Hosted UI経由でGoogleアカウントでログイン
- **ノート管理**: 作成、読み取り、更新、削除 (CRUD操作)
- **Markdownサポート**: 見出し・太字・斜体・箇条書き・引用をツールバーから挿入できます。太字は Ctrl/Cmd+B、斜体は Ctrl/Cmd+I でも適用できます。
- **自動保存**: タイトル・本文・タグは入力が1秒止まると自動保存されます。「保存済み」を確認してそのまま書き続けられます。保存に失敗した場合は手動で再試行できます。複数のタブで異なる項目を編集した場合は両方の変更を保存します。同じ項目が競合した場合は下書きを残し、「この内容を別のノートに保存」で両方の版を保持できます。
- **ユーザー分離**: 各ユーザーは自分のノートのみアクセス可能

ライブプレビューは、ノート編集画面の「ライブプレビュー」で開けます。広い画面では本文と描画結果を左右に、スマートフォンでは上下に表示します。

## 技術スタック

`main` ブランチへの push により、[GitHub Actions ワークフロー](.github/workflows/nextjs.yml) が実行され、`out` ディレクトリの内容が GitHub Pages にデプロイされます。Next.js 14 では `next export` は非推奨のため、`next.config.js` の `output: 'export'` と `npm run build`（＝`next build`）で静的書き出しされます。

- **Frontend**: Next.js 14, React 18, TypeScript, Tailwind CSS
- **Backend**: AWS Lambda (Node.js), API Gateway, S3
- **認証**: Amazon Cognito, Google OAuth 2.0
- **インフラ**: AWS CDK, CloudFormation
- **CI/CD**: GitHub Actions, GitHub OIDC

## 日本語フォントサポート

このプロジェクトには日本語フォントサポートが組み込まれており、GitHub Actions環境やPlaywrightテストで日本語文字が正しく表示されます。詳細については、[docs/japanese-fonts.md](docs/japanese-fonts.md) を参照してください。

## デプロイ手順

AWS サービスを使用した本格的なデプロイ手順については、[DEPLOY.md](DEPLOY.md) を参照してください。
