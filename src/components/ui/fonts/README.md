# Fonts in this folder

## `archivo-wide-letters.woff2` (4,200 bytes)

The font of the four main sections' titles (`SectionTitle`, #650). It is a part of **Archivo**:

- fixed at width 125 (`wdth`) and weight 600 (`wght`)
- only the letters A–Z and a–z and the space, with their kerning

**Any other character** (a digit, a hyphen, an accent) is shown in the fallback font.
`SectionTitle.test.tsx` checks that every title has only these letters.

### How it was made

From the Latin file of Archivo that `next/font/google` serves (90,096 bytes, with the `wght` and
`wdth` axes), with fontTools 4.60.2 and brotli 1.2.1:

1. `fontTools.varLib.instancer.instantiateVariableFont(font, {"wdth": 125, "wght": 600})`
2. `fontTools.subset` with that text, the default layout features, the `woff2` flavour, and the
   name records 0, 1, 2, 13 and 14 kept (copyright, names and licence)

SHA-256: `8874194b1b620b0d8d48c2961db6f025a6d92c337e86c6f6125849d15165575e`

If the letters, the weight or the width change, also measure `WIDTHS` in `SectionTitle.tsx` again.

### Licence

Copyright 2020 The Archivo Project Authors (https://github.com/Omnibus-Type/Archivo)

This font is licensed under the SIL Open Font License, Version 1.1: the full text is in
[`OFL.txt`](./OFL.txt), from the project's repository. This changed version stays under the same licence.
