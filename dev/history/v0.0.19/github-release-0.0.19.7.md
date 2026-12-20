Markdownのコードとプレビューを行き来すると、対応箇所が一時的に強調されます。プレビューから移動した後に Alt＋← で元の選択範囲とスクロール位置に戻れます。狭い画面では、検索結果を確定すると本文に戻り、Ctrl＋F で検索条件を再表示できます。

[アプリの概要・使い方（README）](https://github.com/KotorinChunChun/MdVisualizer/blob/v0.0.19.7/README.md)

## 主な変更

- 分割表示は左右で独立してスクロールできます。コード側のカーソル移動とプレビュー本文のクリックで相手側の位置を合わせます。Ctrl＋ホイールで両方を拡大・縮小できます。
- 軽量な Lite 起動、起動時の表示設定、検索と置換を追加しました。
- 新規作成とドロップでテキストや図表を開けます。CSV・TSVは表として編集できます。

## 確認した範囲

Windows版で、前の版の設定・合成履歴の読み戻し、表示切替、検索、編集、保存とKotorinToysの起動・終了を確認しました。別PCへの初回導入、組織のSharePointへの実接続と実際のAI通信は今回の検証に含みません。

## ダウンロード

Windows x64向けの開発版です。KotorinToysからの管理はWindows 11 x64が対象です。Microsoft Edge WebView2 Runtimeが別途必要です。

- `MdVisualizer_0.0.19.7_x64.msix` は署名付きのインストール用パッケージです。
- `MdVisualizer_0.0.19.7_x64_portable.zip` は展開した `mdvisualizer.exe` を直接起動するポータブル版です。GitHubの Source code は実行用ZIPと異なります。
- `MdVisualizer.cer` はMSIXの公開証明書です。発行元は `CN=KotorinChunChun`、拇印は `475BABC3C3D1E871D90503D45CC5236216D85EE8` です。
- `SHA256SUMS.txt` で3ファイルのSHA-256を照合できます。

## インストール・更新

KotorinToys 0.1.16以降のコレクションにこの版が表示されたら、MdVisualizerを選んで導入または更新できます。手動の場合は、作業を保存してアプリを終了し、MSIXを開きます。旧版をアンインストールする必要はありません。初回に証明書が信頼されていない場合は、配布元と拇印を確認し、配布元を信頼する場合に限り、ローカルコンピューターの「信頼されたユーザー」に公開証明書を登録してください。

[Microsoft Edgeでのダウンロード手順](https://github.com/KotorinChunChun/KotorinToys/blob/main/docs/github-release-download-edge.md)
