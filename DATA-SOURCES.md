# Data sources and licences

Every piece of dictionary data comes from one of these open datasets. Nothing is invented: when a source has no
value for a field, the field stays empty. Attribution is shown in the footer of every page and on /about-the-data.

| Data | Source | Licence | Commercial use | What we must do |
|---|---|---|---|---|
| Words, pinyin, English definitions, traditional/simplified pairs | [CC-CEDICT](https://cc-cedict.org/) (via the `cedict-json` package, release 2025-12-13) | CC BY-SA 4.0 | Yes | Credit CC-CEDICT with a link; definitions we change or add to stay under CC BY-SA 4.0 |
| Character decomposition, radical, short definition, etymology hints | [Make Me a Hanzi](https://github.com/skishore/makemeahanzi) `dictionary.txt` (derived from Unihan and cjklib) | LGPL-3.0 (data file) | Yes | Credit and link; the seed file derived from it is published in this repository |
| Stroke-order animation data | [hanzi-writer-data](https://github.com/chanind/hanzi-writer-data) (from Make Me a Hanzi `graphics.txt`, Arphic fonts) | Arphic Public License | Yes | Credit and link; data loaded unchanged from jsDelivr |
| Stroke-order player | [Hanzi Writer](https://hanziwriter.org) | MIT | Yes | Keep the licence notice |
| Example sentences and English translations | [Tatoeba](https://tatoeba.org) (via the `tatoeba-sentence-pairs-in-mandarin-chinese-english` package) | CC BY 2.0 FR | Yes | Credit Tatoeba and link each sentence to its page (we keep the Tatoeba ids) |
| HSK 2.0 word levels | [complete-hsk-vocabulary](https://github.com/drkameleon/complete-hsk-vocabulary) (old HSK lists) | MIT | Yes | Keep the licence notice |
| HSK 3.0 word levels | Mandarin Zest's own HSK 3.0 list (the one used in the Club app and the HSK Map) | Mandarin Zest | Yes | – |
| Kangxi radical names | Unicode Character Database (Kangxi Radicals block) | Unicode License v3 | Yes | – |
| Sentence pinyin | Generated with [pinyin-pro](https://github.com/zh-lx/pinyin-pro) (MIT) and CC-CEDICT word boundaries | – | Yes | Shown as "pinyin generated automatically"; corrections in the admin |
| Simplified ↔ traditional sentence conversion | [opencc-js](https://github.com/nk2028/opencc-js) (MIT, OpenCC data Apache-2.0) | MIT / Apache-2.0 | Yes | – |

Not used, on purpose: character frequency lists whose licences don't clearly allow commercial use. The
`frequency_rank` column stays empty until a source with a clear licence is chosen.
