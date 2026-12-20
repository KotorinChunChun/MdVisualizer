# Windows版のGitHub公開

2026-10-28着手、29日継続。利用者はリポジトリを公開へ変更し、Windows版をGitHubへリリースすることを承認済み。KotorinToysから署名付きMSIXを導入・管理できるようにする。

- [x] 0.0.19.3 betaへ進め、定義・管理応答・タイトル・MSIX版を一致させる。
- [x] Git履歴・配布物の秘密検査と共有Web子Gitの公開可否を確認する。
- [x] 既存の署名・ポータブル生成経路でWindows成果物を作り、署名・版・内容・ハッシュを検査する。
- [x] 関連回帰と隔離管理連携を検証してコミットする。
- [x] 明示承認済みの公開設定変更・GitHub Release・匿名再取得を確認する。

Windows成果物とGitHub公開に限定し、SPFx・FTP配布サイト・利用者環境へのインストール・信頼登録は行わない。起動中の既存MSIXと利用者文書を保護する。

## 生成・検証結果

- frontend全回帰は同時実行数2で231ファイル・5,769件成功。初回はMermaid beforeAllの30秒期限で1ファイルが失敗しており、無制限並列時の結果と再実行結果を分けて保持した。production build成功（既知の大きいchunkの警告あり）。
- Rustは199件成功・既存の外部サービス試験2件ignore。release build成功。
- 署名MSIXは13,658,734 bytes、SHA-256 b642b57f9e3566d17ce1a4c60330f040b66fea2129b8a0adbdd7e6651f5859f0。共通証明書475BABC3C3D1E871D90503D45CC5236216D85EE8、既存Application Id MdVisualizerを維持。
- 実MSIXのWindows署名・Identity・全BlockMap・容量・SHA-256照合が成功。OPC ZIPの%40とBlockMapの@を本体で正規化する修正を実物で検証した。
- production EXEの隔離連携19件成功。通常起動・版・契約2・誤PID拒否・再表示・2画面・正常終了・設定分離・--startup拒否・最終画面終了後の非常駐を確認。利用者版・文書には操作しない。
- MdVisualizerと共有Web子Gitの全Git履歴検査は各0件。共有Web子Gitの公開設定は変更許可が未確定のため維持する。今回のWindowsバイナリ公開とは別に扱う。
- GitHub専用のガード付き公開スクリプトを追加。確認引数なしの実行拒否・PowerShell構文検査を確認。既存版上書き、main不一致、Identity・署名・ZIP内容の不一致を拒否する。
- 実OSでの新規MSIX導入・更新・削除、未信頼証明書の別PC、実画面での編集／未保存ダイアログは未受入。

## 公開結果

- リポジトリをpublicへ変更し、採用35cc36bをmainへfast-forwardで反映。v0.0.19.3のGitHub prereleaseを公開した。
- 公開先：https://github.com/KotorinChunChun/MdVisualizer/releases/tag/v0.0.19.3
- MSIX、ZIP、公開CER、SHA256SUMSを認証なしで再取得し、全SHA-256一致。MSIX 13,658,734 bytes、ZIP 13,280,538 bytes、CER 1,032 bytes。
- MSIX配布入力100ファイルの秘密検査0件。コミット後の全Git履歴検査も完了して0件。Web子Gitの公開設定は変更していない。
- GitHub公開スクリプトのWhatIf事前検査・本実行とも成功。SPFx、FTP、既存インストール、証明書信頼登録は変更していない。

## 2026-10-30 0.0.19.4 betaのWindows更新

ユーザーの「リリースしてください」により、このチャットで継続しているGitHub Windows配布を更新する。採用3bb6c30、共有Web b12677b。HTTPS Wiki Markdownの選択、受信URL診断・コピー、ショートカット表示・キー、白文字エラー、GUI検証分割を含む。SPFx・FTP配布先・導入済みアプリ・証明書信頼は今回変更しない。

- [x] P1：既存更新スクリプトで0.0.19.4へ進め、定義と公開ノートを揃える。全回帰の前回結果と今回差分を照合し、関連試験・リリース安全性・production生成を検証する。
- [x] P2：固定証明書で署名したMSIXと許可リストZIPを検証し、秘密検査・採用ソースをコミット。既存ガード付きGitHub公開処理のWhatIfを確認する。
- [x] P3：採用ソースを公開mainへ反映して新規prereleaseを公開。匿名再取得のハッシュを照合し、KotorinToysの一覧・取得情報を更新する。

前回の最終機能ソースb8f6097でfrontend5,779件・Rust208件が成功し、実画面の受信・コピー・Ctrl+O・設定保存・文字色も確認済み。その後は検証基盤と資料のみを変更し、22件の自己試験が成功した。版番号だけを変更した今回のソースで無条件に全frontendを再実行せず、関連試験、版整合、実production成果物の検証を追加する。未確認の実テナント取得と録画不良の記録を維持する。

P1結果：関連frontend4ファイル32件、共有投影、増分型検査、公開安全性／版更新の自己検証、GUI基盤22件が成功。Rust初回は207成功・タイトルの旧版固定1失敗・2ignoredだった。タイトル試験を配布設定との照合へ修正し、最終208成功・2ignoredを確認した。版以外の製品動作コードは変えていない。既存MSIX生成入口でproduction build・固定証明書署名に成功し、単独EXEのZIPも生成した。大きいchunk等の既知警告あり。各工程の時刻・所要時間・初回失敗をlogs/github-release-20261030/へ保存した。
P2結果：実MSIX 13,730,092 bytes、SHA-256 98365741e781e9adcbb317efbe7dc6206d4729ec5d766f7362605a23984faffd。ZIP 13,345,162 bytes、SHA-256 474d92f046be54ea3bb0a1073305fa05610b44f61410075919fb431cc43a555c。固定署名者・Identity・全BlockMap・ハッシュをKotorinToysの実検証器でも照合した。専用設定とコピーした同一ハッシュEXEで管理連携19件成功し、非常駐・無表示起動拒否・正常終了を確認。KotorinToysのMSIX関連97件も成功した。配布入力100ファイル、前回公開main以降の採用差分と共有子の採用差分の秘密検査はすべて検出0件。KotorinToys側の生ログはv0.1.16/logs/md-release-20261030/に保存。

共有Webの既存mainは別系列の変更を含み、採用b12677bを含まないため上書きしない。非公開のまま今回の採用ソースを専用参照へ保存する。公開ノートへ修正点と実テナント・実MSIX導入の未受入を明記した。
P3公開結果：v0.0.19.4を2026-10-30T08:52:23Zに公開した。Releaseの採用コミットはb09c7aeb008dd2be930dca2f889883174e8fdd16。MSIX・ZIP・CER・SHA256SUMSの4資産を認証なしで再取得し、全容量・SHA-256・GitHub digestが一致。公開先：https://github.com/KotorinChunChun/MdVisualizer/releases/tag/v0.0.19.4

KotorinToysは8c64f22で公開定義・配布台帳・参照・利用案内を更新した。本体インストーラーの作り直しは不要で、既存0.1.16以降の公開一覧経路で新版を取得できる。公開情報更新Actions 41029641284は成功（ジョブ16秒）。匿名の公開configとrelease-indexに0.0.19.4を確認し、本体と同じ検証器のオンライン照合は13件・エラー0件。MdVisualizerのtag・容量・SHA-256は公開照合済みとなった。

公開・再取得・一覧反映まで完了した。導入済みアプリ、証明書信頼、SPFx、FTP配布は更新していない。実テナントの認証・権限・取得、実MSIX導入・更新、別PCは未受入のまま。機能の実画面確認と固定画面になった不合格録画の過去記録を維持し、今回のCLI配布検証を同じGUI受入へ置き換えない。
## Windows版 0.0.19.7 beta

[GitHub Release](https://github.com/KotorinChunChun/MdVisualizer/releases/tag/v0.0.19.7) を新規公開。タグと公開時の main は 70ef0060a5c23c83fd1d6d5d46dab28f2869bb2a。共有元 8952911f6b37c64a686de92744aedad11e0de12f は非公開の専用ブランチに保存した。旧タグと旧Releaseは維持。

4資産を認証なしで取得し、HTTP 200、容量、配布元のSHA-256、GitHub digestを確認。ハッシュ一覧の3項目が一致し、再取得したMSIXも署名、固定Identity、BlockMapの検査に合格した。

| 資産 | バイト数 | SHA-256 |
| --- | ---: | --- |
| MdVisualizer_0.0.19.7_x64.msix | 13879227 | 61c254dd58096ca69c5679960d596d8762e113449be99faf5f5c5c703efacaac |
| MdVisualizer_0.0.19.7_x64_portable.zip | 13476467 | 5dea78ab758e5b4fa56064c01e1672290fdd6aca3c108f18dbb64c9fa71d745f |
| MdVisualizer.cer | 1032 | 94d25894f47b3f29385829ff300a011f71118fa8b9790501fa0411ba7b05b100 |
| SHA256SUMS.txt | 288 | 2913ede2eb0d58f15efd54186a5734fdb0ce23b23a89752f2e4482f8189fc4ea |

正式導入済みの検証PCでは、設定・履歴の保存領域をローカルで保護し、同じ発行元と証明書の公開MSIXを使って0.0.19.6から0.0.19.7へ上書き更新。アプリの登録・署名は正常、実行ファイルは配布物と一致し、保護対象の全ファイルで更新前後のSHA-256が一致した。更新前後とも停止状態で、強制終了、証明書の追加、再起動は行っていない。親の公開索引やGitリンク、Web配布はこの作業では変更していない。
