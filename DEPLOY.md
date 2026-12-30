# デプロイ手順

## デプロイ順（ランブック）

1. **Google Console**

   * 同意画面（外部）→ 承認済みドメインに `amazoncognito.com`
   * OAuthクライアントID（Web）発行

     * リダイレクトURI：`https://<domain>.auth.ap-northeast-1.amazoncognito.com/oauth2/idpresponse`
       ※ `<domain>` は、手順3で設定する Cognito ドメインプレフィックス（例: `notes-app-prod`）に置き換えてください。
   * Client ID/Secret を控える

2. **AWS（Secrets Manager）**

   * `google/oauth` に

     ```json
     {"client_id":"xxxx.apps.googleusercontent.com","client_secret":"yyyy"}
     ```

3. **CDK（UserPool/IdP/Domain/API/S3/Lambda）**

   * User Pool + Google IdP（Secrets参照）
   * **Domain**：`domainPrefix`（例 `notes-app-prod`）
   * User Pool Client（Auth Code + PKCE、callback/logout は後で上書き可）
   * API Gateway / Lambda / S3 / CORS

4. **CDKデプロイ**

   * PowerShell:

     ```powershell
     npm i -g aws-cdk
     cd cdk; npm ci
     # 例: aws://123456789012/ap-northeast-1
     cdk bootstrap aws://<account-id>/<region>
     cdk deploy
     ```
   * 出力：Hosted UI ドメイン、API URL、クライアントID

5. **CognitoのコールバックURLを確定**

   * `https://<user>.github.io/<repo>/callback` を **User Pool Client** に登録
   * ログアウトURL：`https://<user>.github.io/<repo>/`

6. **GitHub Pages（config）**

   * `/config/config.json` に公開値のみ配置：

     ```json
     {
       "apiBaseUrl": "https://xxxx.execute-api.ap-northeast-1.amazonaws.com/prod",
       "cognitoDomain": "https://<domainPrefix>.auth.ap-northeast-1.amazoncognito.com",
       "clientId": "xxxx"
     }
     ```

7. **GitHub OIDC（既定方針どおり）**

   * Actionsロールで `secretsmanager:GetSecretValue`（`google/oauth`）とCDK一式権限
   * `deploy.yml` で OIDC AssumeRole → `cdk deploy`

## 動作確認（3分チェック）

* **Hosted UI**：
  `https://<domain>.auth.ap-northeast-1.amazoncognito.com/login` → Googleでサインインできる
* **Callback一致**：
  Pagesの`/callback`に戻ってトークン交換が完了する（`redirect_uri_mismatch`が出ない）
* **API + 署名URL**：
  ログイン後、`/notes/sign` に `action=put,key=test.md` POST → URL返る → そのURLへPUTで200
* **S3反映**：
  バケットに`<sub>/.../test.md`が出来ている

## 詰まりやすい点（落とし穴だけ）

* Googleの**承認済みリダイレクトURI**が Cognito ドメインの`/oauth2/idpresponse`になっていない
* User Pool Client の **callback/logout URL** に Pages のURLを入れ忘れ
* CORS：API/S3で `https://<user>.github.io` を許可していない
* Secrets名/キー名の typo（`google/oauth`, `client_id`, `client_secret`）

## Node.js バージョン管理

### ランタイム構成（Issue #133 の移行後）

| 対象 | バージョン |
|---|---|
| GitHub Actions（AWS CDKビルド・デプロイ） | Node.js 24 |
| GitHub Actions（Pagesフロントエンドビルド） | Node.js 22（Lambda移行とは別） |
| AWS Lambda ランタイム | `NODEJS_24_X` |
| `@types/node` | `^22.0.0` |

Lambda Node.js 22 のサポート終了予定は 2027年5月30日。Node.js 24 は同じ AL2023 ベースで、Lambda のサポート終了予定は 2028年4月30日。最新日程は [AWS公式ランタイム表](https://docs.aws.amazon.com/lambda/latest/dg/lambda-runtimes.html) を参照。Pages の Node.js 22 更新は別途扱う。

### 移行履歴

| 日付 | 変更内容 |
|---|---|
| 2026-03-11 | Node 18（Lambda）・Node 20（CI）→ Node 22 へ移行 |
| 2026-03-11 | `eslint` を `8.38.0` → `^8.57.0` に更新（peer dependency解消） |
| 2026-03-11 | `npm audit fix` により脆弱性を 30件 → 7件に削減 |

### 残存脆弱性（保留中）

残り 7件（high）は Next.js を v14 → v16 へアップグレードすることで解消できるが、破壊的変更が伴うため保留中。

| 脆弱性 | 影響パッケージ | 対応方針 |
|---|---|---|
| `glob` CLI command injection | `eslint-config-next@14.x` | Next.js 16 アップグレード時に解消 |
| `minimatch` ReDoS (3件) | `@typescript-eslint`（eslint-config-next 内） | 同上 |
| `next` DoS (2件) | `next@14.x` | Next.js 16 アップグレード時に解消 |