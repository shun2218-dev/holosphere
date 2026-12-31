/** The day every account was last checked. */
export const X_ACCOUNTS_REVIEWED_ON = '2026-12-31';

export interface XAccounts {
  /** On their page of the official site: https://hololive.hololivepro.com/talents/ */
  main: string;
  /**
   * A second account of their own. The official site has none of these: the owner of
   * HoloSphere confirmed each one (#670). Only for people who are still active.
   */
  sub?: string;
}

/**
 * Each talent's X accounts, without the `@`, by `talents.id` (#670). Someone new needs a
 * line here: the test fails without one. Never add an account that isn't confirmed.
 */
export const X_ACCOUNTS: Readonly<Record<string, XAccounts>> = {
  sora: { main: 'tokino_sora' },
  roboco: { main: 'robocosan', sub: 'maybe_robochan' },
  miko: { main: 'sakuramiko35', sub: 'mikochisub' },
  'hoshimachi-suisei': { main: 'suisei_hosimati', sub: 'suisei_submati' },
  azki: { main: 'AZKi_VDiVA' },
  'aki-rosenthal': { main: 'akirosenthal', sub: 'akirose_sub' },
  'akai-haato': { main: 'akaihaato', sub: 'akaihaatosub' },
  'natsuiro-matsuri': { main: 'natsuiromatsuri', sub: '7216_2nd' },
  'nakiri-ayame': { main: 'nakiriayame', sub: 'YODAYOsub' },
  'yuzuki-choco': { main: 'yuzukichococh' },
  'oozora-subaru': { main: 'oozorasubaru' },
  'minato-aqua': { main: 'minatoaqua' },
  'murasaki-shion': { main: 'murasakishionch' },
  fubuki: { main: 'shirakamifubuki', sub: 'fubuchandayo' },
  mio: { main: 'ookamimio', sub: 'ookamimio_sab' },
  'nekomata-okayu': { main: 'nekomataokayu', sub: 'MO_OKAYU_GU' },
  korone: { main: 'inugamikorone', sub: 'k5r6n3' },
  pekora: { main: 'usadapekora' },
  flare: { main: 'shiranuiflare', sub: 'fuu_tan_sub' },
  noel: { main: 'shiroganenoel', sub: 'danchou_sub' },
  marine: { main: 'houshoumarine' },
  kanata: { main: 'amanekanatach' },
  watame: { main: 'tsunomakiwatame' },
  towa: { main: 'tokoyamitowa', sub: '108_towasama' },
  'himemori-luna': { main: 'himemoriluna', sub: 'lunatan_nanora' },
  'kiryu-coco': { main: 'kiryucoco' },
  lamy: { main: 'yukihanalamy', sub: 'YukihanaWamy' },
  'momosuzu-nene': { main: 'momosuzunene', sub: '_nenechidayo' },
  botan: { main: 'shishirobotan', sub: '446_bo' },
  'omaru-polka': { main: 'omarupolka', sub: 'polkasub' },
  laplus: { main: 'LaplusDarknesss', sub: 'wagahaida_L' },
  'takane-lui': { main: 'takanelui', sub: 'sub_luilui' },
  'hakui-koyori': { main: 'hakuikoyori' },
  'kazama-iroha': { main: 'kazamairohach' },
  'sakamata-chloe': { main: 'sakamatachloe' },
  'otonose-kanade': { main: 'otonosekanade' },
  'ichijou-ririka': { main: 'ichijouririka' },
  'juufuutei-raden': { main: 'juufuuteiraden' },
  'todoroki-hajime': { main: 'todoroki_hajime' },
  'hiodoshi-ao': { main: 'hiodoshiao' },
  'isaki-riona': { main: 'isakiriona' },
  'koganei-niko': { main: 'koganeiniko' },
  'mizumiya-su': { main: 'mizumiya_su' },
  'rindo-chihaya': { main: 'rindochihaya' },
  'kikirara-vivi': { main: 'kikiraravivi' },
  'achichi-mela': { main: 'achichi_mela' },
  'sorashina-sopia': { main: 'sorashina_sopia' },
  'suzuna-tsuzuri': { main: 'suzuna_tsuzuri' },
  'hyakuto-kyoko': { main: 'hyakuto_kyoko' },
  'mori-calliope': { main: 'moricalliope', sub: 'moricalliope_jp' },
  'takanashi-kiara': { main: 'takanashikiara' },
  'ninomae-inanis': { main: 'ninomaeinanis' },
  'gawr-gura': { main: 'gawrgura' },
  'watson-amelia': { main: 'watsonameliaEN' },
  irys: { main: 'irys_en' },
  'ouro-kronii': { main: 'ourokronii' },
  'hakos-baelz': { main: 'hakosbaelz', sub: 'iamhakosbaelz' },
  'tsukumo-sana': { main: 'tsukumosana' },
  'ceres-fauna': { main: 'ceresfauna' },
  'nanashi-mumei': { main: 'nanashimumei_en' },
  'shiori-novella': { main: 'shiorinovella' },
  'koseki-bijou': { main: 'kosekibijou' },
  'nerissa-ravencroft': { main: 'nerissa_en' },
  'fuwawa-abyssgard': { main: 'fuwamoco_en' },
  'mococo-abyssgard': { main: 'fuwamoco_en' },
  'elizabeth-rose-bloodflame': { main: 'ERBloodflame' },
  'gigi-murin': { main: 'gigimurin' },
  'cecilia-immergreen': { main: 'ceciliaimgreen' },
  'raora-panthera': { main: 'raorapanthera' },
  'ayunda-risu': { main: 'ayunda_risu' },
  'moona-hoshinova': { main: 'moonahoshinova' },
  'airani-iofifteen': { main: 'airaniiofifteen' },
  'kureiji-ollie': { main: 'kureijiollie' },
  'anya-melfissa': { main: 'anyamelfissa' },
  'pavolia-reine': { main: 'pavoliareine' },
  'vestia-zeta': { main: 'vestiazeta' },
  'kaela-kovalskia': { main: 'kaelakovalskia' },
  'kobo-kanaeru': { main: 'kobokanaeru' },
};

export function xUrl(handle: string): string {
  return `https://x.com/${handle}`;
}
