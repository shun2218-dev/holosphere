import type { ArtworkCrop } from '@/domain/video/artwork';

export interface TalentPicture {
  /** `talents.id`. */
  talentId: string;
  /** A video on their own channel. */
  videoId: string;
  crop: ArtworkCrop;
}

/**
 * The picture for each talent on `/talents`. Someone has looked at every crop, and
 * a picture doesn't change when view counts do. How they are chosen, and when one
 * may change, is in `docs/UI_SPEC.md` §1.2. A talent who isn't here gets a plain
 * panel in their colour.
 */
export const TALENT_PICTURES: readonly TalentPicture[] = [
  {
    talentId: 'sora',
    videoId: 'qz2vIm2XK5A',
    crop: { x: 151, y: 58, width: 351, squareY: 58 },
  },
  {
    talentId: 'roboco',
    videoId: '5A_RqpENxvg',
    crop: { x: 105, y: 0, width: 405, squareY: 43 },
  },
  {
    talentId: 'miko',
    videoId: 'X9zw0QF12Kc',
    crop: { x: 176, y: 36, width: 378, squareY: 112 },
  },
  {
    talentId: 'hoshimachi-suisei',
    videoId: 'UpEPkPg8YP4',
    crop: { x: 669, y: 187, width: 351, squareY: 281 },
  },
  {
    talentId: 'azki',
    videoId: 'rWodZoF-Ktk',
    crop: { x: 719, y: 22, width: 508, squareY: 55 },
  },
  {
    talentId: 'aki-rosenthal',
    videoId: 'FZ_Ncg2Ho6M',
    crop: { x: 808, y: 0, width: 432, squareY: 29 },
  },
  {
    talentId: 'akai-haato',
    videoId: 'A9HY4DsRTCg',
    crop: { x: 438, y: 14, width: 378, squareY: 75 },
  },
  {
    talentId: 'natsuiro-matsuri',
    videoId: 'llv_1-WEQGg',
    crop: { x: 765, y: 72, width: 378, squareY: 122 },
  },
  {
    talentId: 'nakiri-ayame',
    videoId: 'ECkxzFgbJqQ',
    crop: { x: 511, y: 0, width: 540, squareY: 36 },
  },
  {
    talentId: 'yuzuki-choco',
    videoId: 'UVaN5DI_YYs',
    crop: { x: 822, y: 14, width: 405, squareY: 108 },
  },
  {
    talentId: 'oozora-subaru',
    videoId: '-a9hq46v0Tk',
    crop: { x: 509, y: 0, width: 351, squareY: 103 },
  },
  {
    talentId: 'minato-aqua',
    videoId: '6bnaBnd4kyU',
    crop: { x: 0, y: 0, width: 540, squareY: 86 },
  },
  {
    talentId: 'murasaki-shion',
    videoId: 'IdgsvGvm_Fc',
    crop: { x: 62, y: 58, width: 389, squareY: 110 },
  },
  {
    talentId: 'fubuki',
    videoId: 'mLMASFdWYng',
    crop: { x: 456, y: 22, width: 367, squareY: 144 },
  },
  {
    talentId: 'mio',
    videoId: 'YPm9T622OX0',
    crop: { x: 0, y: 58, width: 389, squareY: 187 },
  },
  {
    talentId: 'nekomata-okayu',
    videoId: 'HOmS6Kn0bn8',
    crop: { x: 344, y: 0, width: 540, squareY: 36 },
  },
  {
    talentId: 'korone',
    videoId: 'nks1I1sY53I',
    crop: { x: 772, y: 0, width: 351, squareY: 23 },
  },
  {
    talentId: 'pekora',
    videoId: 'qY3i8L-YmPU',
    crop: { x: 206, y: 0, width: 432, squareY: 29 },
  },
  {
    talentId: 'flare',
    videoId: 'G4PT1phuM9M',
    crop: { x: 439, y: 0, width: 351, squareY: 23 },
  },
  {
    talentId: 'noel',
    videoId: 'qIRKvXbbbsk',
    crop: { x: 490, y: 0, width: 351, squareY: 94 },
  },
  {
    talentId: 'marine',
    videoId: '_VIeV_LZXHM',
    crop: { x: 631, y: 36, width: 351, squareY: 36 },
  },
  {
    talentId: 'kanata',
    videoId: 'dWhH50ADZTc',
    crop: { x: 180, y: 0, width: 351, squareY: 0 },
  },
  {
    talentId: 'watame',
    videoId: 'cVT_yB1qpYY',
    crop: { x: 332, y: 0, width: 540, squareY: 0 },
  },
  {
    talentId: 'towa',
    videoId: 'TfOx00AOfKo',
    crop: { x: 471, y: 0, width: 351, squareY: 103 },
  },
  {
    talentId: 'himemori-luna',
    videoId: 'owSX1vys9FI',
    crop: { x: 426, y: 0, width: 351, squareY: 108 },
  },
  {
    talentId: 'kiryu-coco',
    videoId: 'khRDaLiyGdA',
    crop: { x: 88, y: 0, width: 540, squareY: 58 },
  },
  {
    talentId: 'lamy',
    videoId: 'Ll3DuikAOYw',
    crop: { x: 156, y: 29, width: 405, squareY: 126 },
  },
  {
    talentId: 'momosuzu-nene',
    videoId: 'K35AflEvvc8',
    crop: { x: 823, y: 72, width: 351, squareY: 109 },
  },
  {
    talentId: 'botan',
    videoId: 'EzHK7Dp6JZI',
    crop: { x: 234, y: 0, width: 351, squareY: 103 },
  },
  {
    talentId: 'omaru-polka',
    videoId: 'uefGU_oOCdk',
    crop: { x: 708, y: 0, width: 351, squareY: 23 },
  },
  {
    talentId: 'laplus',
    videoId: 'oVp_pkFydUg',
    crop: { x: 80, y: 0, width: 351, squareY: 23 },
  },
  {
    talentId: 'takane-lui',
    videoId: 'Q69V7YYfFHY',
    crop: { x: 452, y: 14, width: 389, squareY: 56 },
  },
  {
    talentId: 'hakui-koyori',
    videoId: 'Mt5SB2igQUM',
    crop: { x: 641, y: 0, width: 459, squareY: 31 },
  },
  {
    talentId: 'kazama-iroha',
    videoId: 'LO8TO2kdftE',
    crop: { x: 470, y: 25, width: 378, squareY: 76 },
  },
  {
    talentId: 'sakamata-chloe',
    videoId: 'NmVGKfz0MEs',
    crop: { x: 503, y: 22, width: 351, squareY: 45 },
  },
  {
    talentId: 'otonose-kanade',
    videoId: 'PeitgWu6Yj8',
    crop: { x: 194, y: 72, width: 405, squareY: 126 },
  },
  {
    talentId: 'ichijou-ririka',
    videoId: 'FL0aEkDpOAo',
    crop: { x: 29, y: 72, width: 378, squareY: 173 },
  },
  {
    talentId: 'juufuutei-raden',
    videoId: 'HRCV_lZ3uxM',
    crop: { x: 731, y: 43, width: 432, squareY: 72 },
  },
  {
    talentId: 'todoroki-hajime',
    videoId: 'eB2kswPDFaI',
    crop: { x: 528, y: 0, width: 378, squareY: 60 },
  },
  {
    talentId: 'hiodoshi-ao',
    videoId: 'GtHXTvU-Ik0',
    crop: { x: 600, y: 0, width: 540, squareY: 36 },
  },
  {
    talentId: 'isaki-riona',
    videoId: 'XeP-uZ3_Bgc',
    crop: { x: 285, y: 0, width: 351, squareY: 23 },
  },
  {
    talentId: 'koganei-niko',
    videoId: 'kMGNnYdZ1uU',
    crop: { x: 730, y: 0, width: 486, squareY: 13 },
  },
  {
    talentId: 'mizumiya-su',
    videoId: '_tVZp3ufOOs',
    crop: { x: 758, y: 72, width: 405, squareY: 126 },
  },
  {
    talentId: 'rindo-chihaya',
    videoId: 'YbCspLC7xD8',
    crop: { x: 464, y: 0, width: 351, squareY: 23 },
  },
  {
    talentId: 'kikirara-vivi',
    videoId: 'NGeumGspO2g',
    crop: { x: 144, y: 0, width: 351, squareY: 94 },
  },
  {
    talentId: 'achichi-mela',
    videoId: 'N6QPIKudFmM',
    crop: { x: 680, y: 0, width: 486, squareY: 95 },
  },
  {
    talentId: 'sorashina-sopia',
    videoId: 'gDRaaaP6YRc',
    crop: { x: 0, y: 252, width: 351, squareY: 369 },
  },
  {
    talentId: 'suzuna-tsuzuri',
    videoId: 'Mv1_K4affJw',
    crop: { x: 813, y: 4, width: 367, squareY: 70 },
  },
  {
    talentId: 'hyakuto-kyoko',
    videoId: 'O94fV-syxFI',
    crop: { x: 738, y: 0, width: 405, squareY: 75 },
  },
  {
    talentId: 'mori-calliope',
    videoId: 'h-LOlueKCtk',
    crop: { x: 12, y: 0, width: 540, squareY: 0 },
  },
  {
    talentId: 'takanashi-kiara',
    videoId: 'QI96hnhcr2E',
    crop: { x: 451, y: 0, width: 378, squareY: 50 },
  },
  {
    talentId: 'ninomae-inanis',
    videoId: 'XzkNg89Cq9Y',
    crop: { x: 488, y: 0, width: 367, squareY: 73 },
  },
  {
    talentId: 'gawr-gura',
    videoId: 'W7q8cHY91Ew',
    crop: { x: 439, y: 72, width: 351, squareY: 72 },
  },
  {
    talentId: 'watson-amelia',
    videoId: 'fYVweqOW31w',
    crop: { x: 805, y: 0, width: 475, squareY: 19 },
  },
  {
    talentId: 'irys',
    videoId: 'fevB6h3-kfE',
    crop: { x: 861, y: 68, width: 351, squareY: 115 },
  },
  {
    talentId: 'ouro-kronii',
    videoId: 'Kr2lbQwHQeY',
    crop: { x: 503, y: 0, width: 351, squareY: 56 },
  },
  {
    talentId: 'hakos-baelz',
    videoId: 'hU_Luteyejk',
    crop: { x: 370, y: 0, width: 540, squareY: 36 },
  },
  {
    talentId: 'tsukumo-sana',
    videoId: 'TyZ3rE1kY-Y',
    crop: { x: 426, y: 36, width: 351, squareY: 59 },
  },
  {
    talentId: 'ceres-fauna',
    videoId: '0RMVJTLZOzQ',
    crop: { x: 417, y: 0, width: 356, squareY: 95 },
  },
  {
    talentId: 'nanashi-mumei',
    videoId: 'U-9M-BjFYMc',
    crop: { x: 247, y: 252, width: 351, squareY: 252 },
  },
  {
    talentId: 'shiori-novella',
    videoId: 'd6bT3hjIhug',
    crop: { x: 541, y: 137, width: 351, squareY: 198 },
  },
  {
    talentId: 'koseki-bijou',
    videoId: '1ulTgWcWWRU',
    crop: { x: 285, y: 0, width: 378, squareY: 50 },
  },
  {
    talentId: 'nerissa-ravencroft',
    videoId: 'WLMlYZdynxE',
    crop: { x: 0, y: 14, width: 432, squareY: 43 },
  },
  {
    talentId: 'fuwawa-abyssgard',
    videoId: 'TXmrfsf9PMw',
    crop: { x: 511, y: 0, width: 373, squareY: 124 },
  },
  {
    talentId: 'mococo-abyssgard',
    videoId: 'xuvZmeVhqY4',
    crop: { x: 486, y: 0, width: 373, squareY: 124 },
  },
  {
    talentId: 'elizabeth-rose-bloodflame',
    videoId: 'K8GRFiQAUOU',
    crop: { x: 439, y: 72, width: 351, squareY: 166 },
  },
  {
    talentId: 'gigi-murin',
    videoId: 't3tIj88yzLM',
    crop: { x: 458, y: 0, width: 389, squareY: 93 },
  },
  {
    talentId: 'cecilia-immergreen',
    videoId: 'FZkkGB2bUyo',
    crop: { x: 399, y: 0, width: 405, squareY: 27 },
  },
  {
    talentId: 'raora-panthera',
    videoId: '1BTd20qIfBI',
    crop: { x: 464, y: 0, width: 351, squareY: 56 },
  },
  {
    talentId: 'ayunda-risu',
    videoId: 'HFWBaS2mIYI',
    crop: { x: 528, y: 43, width: 351, squareY: 90 },
  },
  {
    talentId: 'moona-hoshinova',
    videoId: 'qTr2x78_u4k',
    crop: { x: 592, y: 36, width: 351, squareY: 153 },
  },
  {
    talentId: 'airani-iofifteen',
    videoId: 'MJz6SHKmrC4',
    crop: { x: 464, y: 72, width: 351, squareY: 95 },
  },
  {
    talentId: 'kureiji-ollie',
    videoId: 'hWr9Xj7MI0Y',
    crop: { x: 403, y: 36, width: 351, squareY: 153 },
  },
  {
    talentId: 'anya-melfissa',
    videoId: 'yM2_YycccsM',
    crop: { x: 522, y: 0, width: 351, squareY: 56 },
  },
  {
    talentId: 'pavolia-reine',
    videoId: 'VFpOBazE3rs',
    crop: { x: 32, y: 27, width: 384, squareY: 136 },
  },
  {
    talentId: 'vestia-zeta',
    videoId: '4tIZci0Jiv8',
    crop: { x: 516, y: 115, width: 351, squareY: 153 },
  },
  {
    talentId: 'kaela-kovalskia',
    videoId: 'rMhYjCqYR6E',
    crop: { x: 152, y: 50, width: 464, squareY: 112 },
  },
  {
    talentId: 'kobo-kanaeru',
    videoId: 'DR43SQx8Ybc',
    crop: { x: 162, y: 72, width: 405, squareY: 126 },
  },
];

/** Blurred behind the whole page, so it doesn't show who is in it. */
export const TALENTS_BACKDROP = { videoId: 'UbcLPwg_tCU', vertical: false };
