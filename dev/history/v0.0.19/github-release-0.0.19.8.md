LiteでMarkdownを開いたとき、読み込み中の図が繰り返し作り直される問題を修正しました。会話履歴の削除確認とキーボード操作も改善しました。[アプリの使い方](https://github.com/KotorinChunChun/MdVisualizer/blob/v0.0.19.8/README.md)

## ダウンロード

Windows x64向けの開発版です。表示にはMicrosoft Edge WebView2ランタイムが必要です。ランタイムは同梱していません。

- `MdVisualizer_0.0.19.8_x64.msix` はインストール用です。
- `MdVisualizer_0.0.19.8_x64_portable.zip` は展開した `mdvisualizer.exe` を起動します。
- `MdVisualizer.cer` はMSIXの公開証明書です。
- `SHA256SUMS.txt` で上記3ファイルのSHA-256を照合できます。

## インストール・更新

KotorinToys 0.1.16以降のコレクションにこの版が表示されたら、MdVisualizerを選択して導入・更新できます。手動の場合は文書を保存してアプリを閉じ、MSIXを開きます。旧版はアンインストールせず上書きしてください。証明書の登録を求められた場合は、発行元と拇印が一致し、配布元を信頼できる場合に限り、公開証明書をローカルコンピューターの「信頼されたユーザー」に登録してください。

## 署名と確認範囲

MSIXは署名済みです。発行元は `CN=KotorinChunChun`、証明書の拇印は `475BABC3C3D1E871D90503D45CC5236216D85EE8` です。ポータブル版のEXEは署名の対象外です。

Windowsで0.0.19.7からの表示倍率・合成会話履歴・下書きの引き継ぎを確認しました。実際のSharePointテナントへの接続や実プリンターへの出力は未確認です。

## 主な変更

- LiteでMermaidやdraw.ioを含む文書の表示を安定させました。
- HTMLと図表を読み込む部品を更新しました。図によっては幅や高さが変わります。
- 会話の削除を確認している間の二重操作を防ぎ、履歴の保持日数を0日に設定して後処理が失敗したときに再試行できるようにしました。
- キーボード操作中のフォーカスを保ち、再読込ボタンの表記をそろえました。

[Microsoft Edgeでのダウンロード手順](https://github.com/KotorinChunChun/KotorinToys/blob/main/docs/github-release-download-edge.md) · [不具合を報告する](https://github.com/KotorinChunChun/MdVisualizer/issues)
